#!/usr/bin/env bash
# Daily server check, run over SSH by .github/workflows/server-health.yml (forced command, see DEPLOY.md).
# The workflow log is world-readable: print only a check name and OK/FAIL, never details.
set -uo pipefail
BACKUP_DIR="${BACKUP_OUT_DIR:-$HOME/seoul-tennis-backups}"
FAILED=0
check() {
  if "${@:2}" >/dev/null 2>&1; then echo "OK    $1"; else echo "FAIL  $1"; FAILED=1; fi
}

http_ok() { curl -fsS -m 20 --retry 3 --retry-delay 10 --retry-all-errors -o /dev/null "$1"; }

# The 04:30 backup must exist and must not be a stub.
backup_recent() { [ -n "$(find "$BACKUP_DIR" -maxdepth 1 -name 'seoul-tennis-*.dump.age' -mmin -1560 -size +500k -print -quit)" ]; }

# At least one real check (not skipped) lately. The timer rests from 23:00 to 06:00 KST.
alerts_recent() {
  local hour hours=3 log
  hour=$((10#$(TZ=Asia/Seoul date +%H)))
  if [ "$hour" -lt 9 ] || [ "$hour" -ge 23 ]; then hours=12; fi
  log=$(journalctl -u seoul-tennis-alerts.service --since "$hours hours ago" -o cat --no-pager) && grep -q '"totalCourts"' <<<"$log"
}

# Runs at 00:07 KST. A run counts only when every job in it succeeded.
daily_recent() {
  local log
  log=$(journalctl -u seoul-tennis-daily.service --since '26 hours ago' -o cat --no-pager) && grep -qx 'daily jobs OK' <<<"$log"
}

disk_free() { [ "$(df --output=pcent / | tail -1 | tr -dc 0-9)" -lt 85 ]; }

# Updates that need a reboot are applied at 05:00 KST (52seoul-tennis-reboot); days of waiting mean that stopped working.
REBOOT_FLAG="${REBOOT_FLAG:-/var/run/reboot-required}"
reboot_done() { [ ! -e "$REBOOT_FLAG" ] || [ -n "$(find "$REBOOT_FLAG" -mmin -4320)" ]; }

# External court sites: fail when the same site failed in each of the last three runs (one bad run is normal; a run
# that could not be stored counts as its own "site"), or when nothing ran although the container has been up for 6 hours.
scrape_ok() {
  local log
  log=$(docker logs --since 24h "${APP_CONTAINER:-deploy-app-1}" 2>&1 | grep '^\[scrape-external\]' | tail -3)
  if [ -z "$log" ]; then
    [ $(( $(date +%s) - $(date -d "$(docker inspect -f '{{.State.StartedAt}}' "${APP_CONTAINER:-deploy-app-1}")" +%s) )) -lt 21600 ]
    return
  fi
  ! sed -n 's/.* failed: //p' <<<"$log" | sed -E 's/^(db|error)$/run/' | tr ',' '\n' | sort | uniq -c | grep -q '^ *3 '
}

# Official booking pages read by check-alerts (lib/receptionStatus.ts): fail when the last three attempts all failed,
# e.g. after a page redesign. No line means that no court needed checking.
official_ok() {
  local log
  log=$(docker logs --since 24h "${APP_CONTAINER:-deploy-app-1}" 2>&1 | grep '^\[official-status\]' | tail -3)
  [ "$(grep -c . <<<"$log")" -lt 3 ] || grep -q ' ok' <<<"$log"
}

# KMA retires old API versions; the app then answers null without an error. The district is 강남구.
weather_index_ok() {
  for _ in 1 2 3; do
    curl -fsS -m 20 'http://127.0.0.1:3000/api/living-weather?district=%EA%B0%95%EB%82%A8%EA%B5%AC' | grep -q '"uv":{.*"airDiffusion":{' && return 0
    sleep 10
  done
  return 1
}

# Current weather (KMA) and fine-dust alerts (AirKorea): an expired key or a retired API version must not go unnoticed.
# A short outage passes: the app keeps serving its last good value (weather 2 hours, alerts 3 hours), and the tries
# are 70 seconds apart because the app does not ask a failed source again for 60 seconds.
# answers <path> <pattern>
answers() {
  for try in 1 2 3; do
    [ "$try" = 1 ] || sleep 70
    curl -fsS -m 20 "http://127.0.0.1:3000$1" | grep -qE "$2" && return 0
  done
  return 1
}
# In the background, so that the waiting does not add up to the 5 minutes the workflow allows. The grid is the home page's.
answers '/api/weather?nx=60&ny=127' '"temperature":-?[0-9]' >/dev/null 2>&1 & WEATHER_PID=$!
answers /api/dust-alert '"hasAlert":(true|false)' >/dev/null 2>&1 & DUST_PID=$!

# Statistics jobs run by cron-job.org. The pages keep showing old data when they stop, and missed
# snapshots cannot be filled in later. updated_within <path> <json field> <hours>
updated_within() {
  local at
  at=$(curl -fsS -m 20 --retry 2 --retry-delay 5 --retry-all-errors "http://127.0.0.1:3000$1" | grep -oE "\"$2\":\"[^\"]+\"" | head -1 | cut -d'"' -f4)
  [ -n "$at" ] && at=$(date -d "$at" +%s) && [ $(( $(date +%s) - at )) -lt $(( $3 * 3600 )) ]
}

check "site"         http_ok https://seoul-tennis.com/
check "app+database" http_ok http://127.0.0.1:3000/api/popular-courts
check "backup"       backup_recent
check "backup timer" systemctl is-active seoul-tennis-backup.timer
check "alerts"       alerts_recent
check "alerts timer" systemctl is-active seoul-tennis-alerts.timer
check "daily jobs"   daily_recent
check "daily timer"  systemctl is-active seoul-tennis-daily.timer
check "disk"         disk_free
check "reboot"       reboot_done
check "ext. courts"  scrape_ok
check "official"     official_ok
check "weather idx"  weather_index_ok
check "weather"      wait "$WEATHER_PID"
check "dust alert"   wait "$DUST_PID"
# Every 6 hours: one missed run is tolerated, two in a row are not.
check "snapshots"    updated_within /api/trends lastSnapshotAt 13
check "popular"      updated_within /api/popular-courts updatedAt 26
exit "$FAILED"
