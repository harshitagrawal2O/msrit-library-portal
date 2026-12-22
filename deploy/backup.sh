#!/usr/bin/env bash
# Nightly backup: database dump + files, kept with restic (encrypted, deduplicated).
# Install: cron "30 2 * * * /srv/library/app/deploy/backup.sh >> /var/log/library-backup.log 2>&1"
# One-time setup: export RESTIC_PASSWORD_FILE=/srv/library/restic.pass; restic init --repo "$RESTIC_REPOSITORY"
set -euo pipefail

COMPOSE="docker compose -f /srv/library/app/deploy/docker-compose.yml --env-file /srv/library/app/deploy/.env"
FILES_DIR="${FILES_DIR:-/srv/library/files}"
BACKUP_DIR="${BACKUP_DIR:-/srv/library/backups}"
export RESTIC_REPOSITORY="${RESTIC_REPOSITORY:-$BACKUP_DIR/restic}"
export RESTIC_PASSWORD_FILE="${RESTIC_PASSWORD_FILE:-/srv/library/restic.pass}"
STATUS_FILE="$BACKUP_DIR/backup-status.json"   # the app reads it as BACKUP_STATUS_FILE

write_status() {  # $1 = ok|failed, $2 = message
  local restore_test="null"
  if [ -f "$STATUS_FILE" ]; then
    restore_test=$(sed -n 's/.*"lastRestoreTestAt": *\("[^"]*"\|null\).*/\1/p' "$STATUS_FILE" | head -1)
    [ -n "$restore_test" ] || restore_test="null"
  fi
  printf '{"lastRunAt":"%s","result":"%s","message":"%s","lastRestoreTestAt":%s}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" "$2" "$restore_test" > "$STATUS_FILE"
}
mkdir -p "$BACKUP_DIR/db-dumps"
trap 'write_status failed "Backup failed, see /var/log/library-backup.log"' ERR
STAMP=$(date +%Y%m%d-%H%M%S)
$COMPOSE exec -T db pg_dump -U library -Fc library > "$BACKUP_DIR/db-dumps/library-$STAMP.dump"
# keep the last 14 raw dumps; restic keeps the long history
ls -1t "$BACKUP_DIR"/db-dumps/library-*.dump | tail -n +15 | xargs -r rm -f

restic backup "$FILES_DIR" "$BACKUP_DIR/db-dumps" --tag library
restic forget --keep-daily 14 --keep-weekly 8 --keep-monthly 12 --prune
restic check --read-data-subset=5%

write_status ok "Database dump and files backed up"
echo "Backup finished $STAMP"
