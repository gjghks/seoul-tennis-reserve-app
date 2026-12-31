#!/usr/bin/env bash
# Call one cron route of the local app container: run-cron.sh <route>. Exits non-zero unless it answers 2xx.
set -euo pipefail
ENV_FILE="${ENV_FILE:-$(cd "$(dirname "$0")/.." && pwd)/.env.production}"
SECRET=$(grep -E '^CRON_SECRET=' "$ENV_FILE" | cut -d= -f2- | tr -d "\"'\r" || true)
[ -n "$SECRET" ] || { echo "CRON_SECRET is missing"; exit 1; }
# The header goes through stdin so the secret never shows up in the process list.
printf 'header = "Authorization: Bearer %s"\n' "$SECRET" |
  curl -sS --fail-with-body -m 90 -K - "${APP_URL:-http://127.0.0.1:3000}/api/cron/$1"
echo
