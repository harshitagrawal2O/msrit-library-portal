# Restoring from a backup

Backups are made nightly by `deploy/backup.sh` (restic). Each snapshot holds the uploaded files and a PostgreSQL dump.
The Storage page shows the last run. Do a restore test once per semester on a spare machine and write the date into
`backup-status.json` as `lastRestoreTestAt` (ISO date, in the backup folder). The Storage page shows it.

All commands run on the library server. Set the variables once:

```
export RESTIC_REPOSITORY=/srv/library/backups/restic
export RESTIC_PASSWORD_FILE=/srv/library/restic.pass
```

## 1. Look at the snapshots
```
restic snapshots
```

## 2. Restore the files
```
docker compose -f deploy/docker-compose.yml --env-file deploy/.env stop app worker
restic restore latest --tag library --target /srv/library/restore
# files are under /srv/library/restore/srv/library/files, dumps under .../backups/db-dumps
rsync -a /srv/library/restore/srv/library/files/ /srv/library/files/
```

## 3. Restore the database
```
DUMP=$(ls -1t /srv/library/restore/srv/library/backups/db-dumps/library-*.dump | head -1)
docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d db
docker compose -f deploy/docker-compose.yml --env-file deploy/.env exec -T db dropdb -U library --if-exists library
docker compose -f deploy/docker-compose.yml --env-file deploy/.env exec -T db createdb -U library library
docker compose -f deploy/docker-compose.yml --env-file deploy/.env exec -T db pg_restore -U library -d library --no-owner < "$DUMP"
```

## 4. Start again and check
```
docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d
curl -s https://<your-site>/api/health
```
Sign in as the librarian, open a course pack file and a student submission to confirm the files and database match.

## What a backup does not contain
`deploy/.env` (passwords) and the TLS certificates. Keep a separate copy of both in a safe place.
