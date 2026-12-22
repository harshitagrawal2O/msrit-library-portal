# MSRIT Library

The library's public website and a role-based back office (librarian, HOD, staff) with student submissions by USN.
Built from the PRD in `docs/PRD.md`. Differences from the PRD and open questions: `docs/PRD_GAPS.md`.
How the code is organised: `docs/ARCHITECTURE.md`.
Sathne, the AI assistant, the weekly Groq key rotation and the VTU remote access search: `docs/SATHNE.md`.

## Try it on a laptop (no installs beyond Node 22)
```
npm install
npm run db:seed        # creates a local database in .data/ and demo accounts
npm run dev            # http://localhost:3000
```
Demo logins (password `Library@2026demo`): `admin@demo.test`, `librarian@demo.test`, `hod.cse@demo.test`, `staff.asha@demo.test`.
Student demo link: `/s/DEMOOPEN`. Emails are written to `.data/outbox.jsonl` instead of being sent.
`npm run db:reset` deletes the local data.

## Put it on the college server (Docker)
Needs: a Linux server with Docker, a DNS name, a TLS certificate, a second disk for backups, college SMTP details.

1. Copy the project to `/srv/library/app`. Copy `deploy/.env.production.example` to `deploy/.env`, set the passwords and `APP_URL`.
2. Put `fullchain.pem` and `privkey.pem` in the folder named by `TLS_DIR`. Edit `server_name` in `deploy/nginx.conf`.
3. Start everything and create the database tables:
   ```
   docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d --build
   docker compose -f deploy/docker-compose.yml --env-file deploy/.env run --rm app npm run db:migrate
   ```
4. Create the first account (the super admin). It prints a one-time setup link if you leave out `ADMIN_PASSWORD`:
   ```
   docker compose -f deploy/docker-compose.yml --env-file deploy/.env run --rm -e ADMIN_EMAIL=it@college.edu -e ADMIN_NAME="IT Admin" app npm run admin:create
   ```
   Sign in at `/login?as=admin`, then create the librarian from System administrator, Librarian account.
5. Backups: install restic, run `restic init` once, then add the nightly cron line shown at the top of `deploy/backup.sh`.
6. Monitoring: point an uptime check at `/api/health` (it returns 503 when the database is down, the disk is over 90 percent,
   or the last backup is older than 36 hours or failed).

Containers: `db` (PostgreSQL 16), `clamav` (virus scan, uploads are refused if it is not running), `app`, `worker`
(closes requests at their deadline, purges expired data, daily digest email), `nginx`.

## Launch checklist
- [ ] `docs/PRD_GAPS.md` questions answered (USN pattern, campus IP ranges, retention years, SMTP).
- [ ] Settings reviewed under System administrator, System settings (campus IP ranges, USN pattern, retention).
- [ ] ClamAV container healthy (`docker compose ... ps`), and an EICAR test file is rejected on a staff upload.
- [ ] A phone on mobile data can open `/s/<code>` and upload a photo.
- [ ] One full backup done and one restore tested (`docs/RESTORE.md`).
- [ ] Disk: at least 2 TB usable for submissions plus the same again for backups (PRD sizing estimate).
- [ ] HTTPS works and http redirects to it. `TRUST_PROXY=1` is set (it is in the Compose file).
- [ ] Librarian, one HOD and one staff member have signed in and changed their passwords.
- [ ] Demo accounts do not exist on the server (the seed script refuses to run in production).

## Everyday commands
| Task | Command |
|---|---|
| Type check | `npm run typecheck` |
| New migration after a schema change | `npm run db:generate`, then `npm run db:migrate` |
| Run the background jobs once | `npm run worker` |
| Unit tests | `npm test` |
| Create a super admin | `npm run admin:create` (set `ADMIN_EMAIL`) |
| Import the msritlibrary.org content (idempotent; also run by `db:seed`) | `npm run db:seed` |
| Re-fetch the old Wix documents and live-site snapshot | `npx tsx scripts/content/snapshot-live.ts`, `npx tsx scripts/content/fetch-documents.ts`, `npx tsx scripts/content/fetch-live-images.ts` (files go to `scripts/content/files/`, which is not committed) |
| Content coverage report against the live site | `npx tsx --conditions react-server scripts/content/coverage.ts` (writes `docs/CONTENT_COVERAGE.md`) |
| Try seeds without touching `.data` | set `PGLITE_DIR` and `LIBRARY_DATA_DIR` to a temp folder before `db:reset` / `db:seed` |
