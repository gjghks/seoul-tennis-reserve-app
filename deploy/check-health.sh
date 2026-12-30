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

disk_free() { [ "$(df --output=pcent / | tail -1 | tr -dc 0-9)" -lt 85 ]; }

# Updates that need a reboot are applied at 05:00 KST (52seoul-tennis-reboot); days of waiting mean that stopped working.
REBOOT_FLAG="${REBOOT_FLAG:-/var/run/reboot-required}"
reboot_done() { [ ! -e "$REBOOT_FLAG" ] || [ -n "$(find "$REBOOT_FLAG" -mmin -4320)" ]; }

check "site"         http_ok https://seoul-tennis.com/
check "app+database" http_ok http://127.0.0.1:3000/api/popular-courts
check "backup"       backup_recent
check "backup timer" systemctl is-active seoul-tennis-backup.timer
check "alerts"       alerts_recent
check "alerts timer" systemctl is-active seoul-tennis-alerts.timer
check "disk"         disk_free
check "reboot"       reboot_done
exit "$FAILED"
