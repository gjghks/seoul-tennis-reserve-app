#!/usr/bin/env bash
# Daily jobs just after midnight KST. Called by seoul-tennis-daily.timer; every job is safe to run again.
# deploy/check-health.sh looks for the last line, so print it only when every job succeeded.
set -uo pipefail
RUN="$(dirname "$0")/run-cron.sh"
FAILED=0
for job in expire-transfers cleanup; do
  # The app can be restarting (a deploy, a reboot): try three times.
  for attempt in 1 2 3; do
    echo "$job (try $attempt)"
    "$RUN" "$job" && continue 2
    [ "$attempt" = 3 ] || sleep "${RETRY_DELAY:-60}"
  done
  echo "$job FAILED"; FAILED=1
done
[ "$FAILED" = 0 ] && echo "daily jobs OK"
exit "$FAILED"
