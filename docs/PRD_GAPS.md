# PRD gaps, deviations and assumptions

Written while building from `docs/PRD.md`. Items marked ASK need an answer from the library before launch.

## Deviations from the PRD stack
| PRD | Built | Why |
|---|---|---|
| Prisma | Drizzle ORM | House stack; same PostgreSQL schema |
| Auth.js or Lucia | Own server-side sessions, Argon2id, lockout, invite and reset tokens | Roles, invite-only accounts and no social login fit a small own module; fewer moving parts. Same security properties the PRD lists |
| Puck page builder | Custom section editor (11 section types, drag and keyboard reorder, live preview at desktop and phone width, draft, publish, versions, rollback) | Typed section data is validated and rendered by React with no raw HTML; fewer dependencies |
| tus protocol | Chunked resumable upload API of our own (same behaviour: resume, retry) | No tus server library for the App Router; behaviour is what the PRD needs |
| BullMQ and Redis | A single `scripts/worker.ts` run in a loop by the `worker` container (or cron) | Only a few jobs (close at deadline, retention, digest, backups); Redis is one more thing for college IT to run |
| REST surface (`/api/...`) | Server actions plus route handlers for files and uploads | Same permissions, less surface to secure |
| Docker Compose, Nginx, restic, ClamAV | Files are written in `deploy/` but could not be run on the development machine | No Docker on it. Test on the college server before launch |
| Local dev database | PGlite (Postgres in-process) when `DATABASE_URL` is unset | Lets anyone run the portal with no install |

## Additions the PRD did not list
- `submission_files`: a submission version holds up to 5 files (PRD limit) but the PRD's Submission has one `media_file_id`.
- `settings`, `sessions`, `auth_tokens`, `upload_log`, `news_items` tables.
- Super admin is a superset of librarian (can do everything a librarian can). The PRD lists them separately without saying so.

## Gaps and the choice made
1. Who creates subjects? PRD never says. Librarian and the department's HOD can (`can.manageSubjects`).
2. Course packs vs the permissions matrix: the matrix says librarian creates packs and staff only upload into them. One pack per subject per academic year; the librarian creates it, staff upload into packs of subjects they are assigned.
3. `Resource` (HOD syllabus and copies) and `CoursePackItem` overlap. Kept separate: resources are department-level documents; course pack items are per subject per year.
4. Visibility enums differ across the PRD (public/hidden, everyone/campus/staff, public/campus/hidden). Kept as three enums matching each place.
5. "Campus network" is not defined. Implemented as an IP range list in settings (`campus.cidrs`). ASK: the college's IP ranges. Until set, "campus only" material is shown to signed-in users only.
6. Retention shows `[N]` years in the PRD. Default 2 years, editable in settings. ASK.
7. USN format: default `^1MS\d{2}[A-Z]{2}\d{3}$` (for example 1MS23CI040), editable in settings. ASK to confirm; lateral-entry USNs have a different pattern.
8. Existing course packs: the PRD does not say where they come from. A bulk import is not built. ASK for a sample.
9. Open question on the catalogue search: the Koha OPAC accepts `?q=`, so the site search box links straight to it in a new tab.
10. Rollover (new academic year): archives last year's packs (read-only) and closes open requests. Staff assignments are not copied; the HOD reassigns.
11. Email: the PRD says "college SMTP". Without it configured, emails are written to `.data/outbox.jsonl` in development and invite links are shown to the inviter on screen.
12. Drive of old files, site migration from msritlibrary.org: not in scope of the PRD, not built.

13. Course pack sections are a fixed list (notes, ppt, question papers, assignments, model answers, sample answers). The PRD says "add, rename and remove sections"; not possible as built. Files can be added, renamed, reordered within a section, hidden, replaced and removed. ASK if custom sections are needed.
14. Staff may create the empty pack for their own subject and year (visibility campus). The PRD says the librarian creates packs. Staff cannot upload to Sample answers; that section is filled from the submissions archive.
15. A campus-only pack is listed publicly with a tag, but its files are locked outside the campus network. A hidden pack is never listed.
16. HOD-6: while a HOD's change awaits approval the old version stays live and HOD editing of that page is locked until the librarian approves, rejects or the HOD withdraws.
17. Department page URLs are `/departments/<code>/<slug>`; slug "home" is the department landing page. News expiry date means the last day shown (through end of day IST).
18. Staff in two departments: a HOD can add an existing staff email to the department (password kept). "Disable" is per department; the login is disabled only when the last department is switched off.
19. Moving a HOD login to a new person creates a new user row and retires the old one (the one-HOD-per-department index requires it). The old email stays reserved.
20. Only requests with late policy "block" auto-close at the deadline. With "accept late" the request stays open until the staff member closes it.
21. Submission limits: "5 files per submission" is per upload, adjustable per request up to 10; hard caps 500 MB per file, 25 MB per question file. A removed USN keeps its uploads and cannot upload again.
22. Student session: a signed cookie bound to the request code and USN, secret from `SESSION_SECRET` (required in production). Per-IP limits need `TRUST_PROXY=1` behind Nginx.
23. Retention: student work of a closed request is purged after the retention years counted from the end of its academic year (1 June); the librarian is emailed 30 days ahead. Work copied into a pack is a separate copy and stays. Audit and upload logs are purged after 3 years. Site pages and site media are purged 30 days after deletion.
24. Backups: nightly restic backup, status file read by the Storage page and `/api/health`. The "weekly encrypted copy to a second location" is not scripted; add a second restic repository on the college's other server.
25. Not built: email OTP for students (PRD marks it a later option), Google Classroom or WhatsApp links, bulk import of old course packs, migration of msritlibrary.org content beyond the seeded pages.

## Not verifiable here
ClamAV scanning, Docker Compose, Nginx limits (body size, rate limits at the proxy), restic backups and restore drills need the real server.
