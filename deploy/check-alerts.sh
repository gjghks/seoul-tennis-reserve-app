#!/usr/bin/env bash
# Run the push-alert check against the local app container. Called by seoul-tennis-alerts.timer.
exec "$(dirname "$0")/run-cron.sh" check-alerts
