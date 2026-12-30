#!/usr/bin/env bash
# Run the push-alert check against the local app container. Called by seoul-tennis-alerts.timer.
set -euo pipefail
ENV_FILE="$(cd "$(dirname "$0")/.." && pwd)/.env.production"
SECRET=$(grep -E '^CRON_SECRET=' "$ENV_FILE" | cut -d= -f2- | tr -d "\"'\r" || true)
[ -n "$SECRET" ] || { echo "CRON_SECRET is missing"; exit 1; }
# The header goes through stdin so the secret never shows up in the process list.
printf 'header = "Authorization: Bearer %s"\n' "$SECRET" |
  curl -sS --fail-with-body -m 90 -K - http://127.0.0.1:3000/api/cron/check-alerts
echo
