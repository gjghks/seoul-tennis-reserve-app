#!/usr/bin/env bash
# Server-side deploy: sync to origin/<branch>, rebuild, restart, verify; roll back on failure.
# Usage: deploy.sh [branch]. Note: edits to this script take effect from the *next* deploy.
set -euo pipefail
trap '' HUP   # a dropped SSH connection must not stop the check and the rollback
BRANCH="${1:-master}"
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
LOG_DIR="$HOME/seoul-tennis-logs"; mkdir -p "$LOG_DIR"   # outside the repo checkout
exec 9>"${DEPLOY_LOCK:-/tmp/seoul-tennis-deploy.lock}"
flock -n 9 || { echo "another deploy is running"; exit 1; }

cd "$APP_DIR"
timeout 60 git fetch --quiet origin "$BRANCH"
git checkout --quiet -B "$BRANCH" "origin/$BRANCH"
SHA=$(git rev-parse --short HEAD)

cd deploy
DC=(docker compose --env-file ../.env.tunnel)
FAIL_LOG="$LOG_DIR/failed-$SHA.log"

# healthy <tries>: a hung app must count as a failure, so every request has a time limit.
healthy() {
  for _ in $(seq 1 "$1"); do
    [ "$(curl -s -m 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/robots.txt || true)" = 200 ] && return 0
    sleep 2
  done
  return 1
}

# Roll back to what is serving now, not to whatever `latest` points at: an interrupted deploy leaves an
# untested image there. If the app is down now, keep the older `prev`.
if healthy 3; then
  RUNNING=$(docker inspect -f '{{.Image}}' "$("${DC[@]}" ps -q app)" || true)
  [ -z "$RUNNING" ] || docker tag "$RUNNING" seoul-tennis:prev
elif ! docker image inspect seoul-tennis:prev >/dev/null 2>&1; then
  docker tag seoul-tennis:latest seoul-tennis:prev 2>/dev/null || true
fi

# Time limits keep a hang from holding the lock; together they fit the 25 minutes GitHub Actions waits.
timeout -k 10 600 "${DC[@]}" build app > "$LOG_DIR/build-$SHA.log" 2>&1 || { echo "deploy FAILED: build error ($SHA); old container still serving. See $LOG_DIR/build-$SHA.log on the server"; exit 1; }

# The old container can already be gone when `up` fails, so a failure here must reach the rollback too.
if timeout -k 10 180 "${DC[@]}" up -d --remove-orphans > "$FAIL_LOG" 2>&1 && healthy 30; then
  rm -f "$FAIL_LOG"
  echo "deploy OK ($SHA)"
  docker image prune -f >/dev/null || true
  timeout -k 5 300 docker builder prune -f --max-used-space 10GB >/dev/null || true
  exit 0
fi

# Never print app logs here: GitHub Actions logs of this public repo are world-readable.
timeout -k 5 30 "${DC[@]}" logs --tail 200 app >> "$FAIL_LOG" 2>&1 || true
if ! docker image inspect seoul-tennis:prev >/dev/null 2>&1; then
  echo "deploy FAILED ($SHA): no previous image to roll back to. See $FAIL_LOG on the server"
  exit 1
fi
APP_OK=
for _ in 1 2 3; do
  docker tag seoul-tennis:prev seoul-tennis:latest >> "$FAIL_LOG" 2>&1 || true
  # Everything first, because the tunnel may be down as well; the app alone when that fails.
  ALL_OK=1; APP_OK=
  timeout -k 10 90 "${DC[@]}" up -d >> "$FAIL_LOG" 2>&1 || {
    ALL_OK=
    timeout -k 10 90 "${DC[@]}" up -d app >> "$FAIL_LOG" 2>&1 || true
  }
  if healthy 15; then
    APP_OK=1
    if [ -n "$ALL_OK" ]; then
      echo "deploy FAILED ($SHA): rolled back to previous image. See $FAIL_LOG on the server"
      exit 1
    fi
  fi
  sleep 5
done
if [ -n "$APP_OK" ]; then
  echo "deploy FAILED ($SHA): the app is serving, but docker compose still fails (tunnel?). See $FAIL_LOG on the server"
else
  echo "deploy FAILED ($SHA): rollback also failed, the site may be down. See $FAIL_LOG on the server"
fi
exit 1
