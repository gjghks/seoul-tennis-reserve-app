#!/usr/bin/env bash
# Daily encrypted dump of the Supabase database (run by seoul-tennis-backup.timer, see DEPLOY.md).
# The server only holds the age *public* key: backups cannot be decrypted here.
set -euo pipefail
umask 077
CONF_DIR="${BACKUP_CONF_DIR:-$HOME/.config/seoul-tennis-backup}"   # db.env, supabase-ca.crt, age-recipient.txt
OUT_DIR="${BACKUP_OUT_DIR:-$HOME/seoul-tennis-backups}"
KEEP_DAYS=30
IMAGE=postgres:17-alpine   # major version must be >= the server's (17)

mkdir -p "$OUT_DIR"
exec 9>"$OUT_DIR/.lock"
flock -n 9 || { echo "another backup is running"; exit 1; }

# Plaintext only ever touches memory-backed storage.
TMP=$(mktemp -d /dev/shm/seoul-tennis-backup.XXXXXX)
NAME="seoul-tennis-$(TZ=Asia/Seoul date +%Y%m%d-%H%M%S).dump.age"
trap 'rm -rf "$TMP" "$OUT_DIR/$NAME.part"' EXIT

docker run --rm --env-file "$CONF_DIR/db.env" -v "$CONF_DIR/supabase-ca.crt:/ca.crt:ro" "$IMAGE" \
  pg_dump --format=custom --schema=public --schema=auth --schema=storage --schema=supabase_migrations \
  > "$TMP/db.dump"

# A dump that cannot be listed, or lacks user data, must not count as a backup.
docker run --rm -i "$IMAGE" pg_restore --list < "$TMP/db.dump" > "$TMP/toc"
for t in 'auth users' 'public users' 'public game_records' 'public reviews'; do
  grep -q "TABLE DATA $t " "$TMP/toc" || { echo "backup FAILED: no data section for $t"; exit 1; }
done

age -R "$CONF_DIR/age-recipient.txt" -o "$OUT_DIR/$NAME.part" "$TMP/db.dump"
mv "$OUT_DIR/$NAME.part" "$OUT_DIR/$NAME"

# Only reached after a good backup, so a broken job never deletes the last copies.
find "$OUT_DIR" -maxdepth 1 -name 'seoul-tennis-*.dump.age' -mtime "+$KEEP_DAYS" -delete
echo "backup OK: $NAME ($(stat -c %s "$OUT_DIR/$NAME") bytes, $(find "$OUT_DIR" -maxdepth 1 -name '*.dump.age' | wc -l) kept)"
