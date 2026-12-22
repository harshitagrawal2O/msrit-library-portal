Central Library Portal: Product
Requirements Document

 Dec 16, 2026 Amogh Shastry

Overview

The Central Library Portal is the college library's public website plus a role-based back
office. In one system the librarian runs the site, HODs run their department pages, staff
share study material and collect assignments, and students submit work with only their
USN. Every file is stored on the library's own server.
Problem today

     The library site is static. Every content change goes through whoever maintains the
     code.
     Departments have no place of their own on the library site for syllabus, question
     papers and notes.
     Teachers collect assignments over WhatsApp, email and Google Classroom, so the
     work is scattered and never reaches the library.
     Course packs are put together by hand and don't build on past student work.
Goals
  1. The librarian can edit any page, section, text, image or video without a developer.
  2. A clear account hierarchy: librarian  HOD  staff, each managing only their own
     scope.
  3. Staff can publish study material and run link-based submissions in under 2 minutes
     per assignment.
  4. Students can submit with no account: open the link, enter their USN, read the
     question, upload.
  5. All files stay on the library server, versioned and logged, so the librarian can add them
     to course packs later.
Non-goals (v1)
     Grading, marks or plagiarism checks.
     Student accounts or logins.

                                                                                                                                                                                                                                                          1 / 19
     Replacing the library management system (OPAC, circulation). The portal only links to
     it.
     A mobile app. The site is responsive and works in a phone browser.

Success metrics (first semester after launch)

Metric                                                Target
Departments with a live department page               [all departments]
Staff who ran at least one submission request         [target %]
Submissions received through the portal               [target count]
Website edits made by the librarian without a         100%
developer
Files lost                                            0

Users and roles

There are four entry points under the Login button at the top right of the site. Each
account is created by the role above it, so access always flows downward.

Role       Who creates   Sign-in               Scope              Main jobs
           the account
Super                    Email +               Whole system       Create or reset the
admin      Set up at     password                                 librarian account,
           install                                                server settings
Librarian  (college IT)  Email +
                         password              Whole website and  Edit every page, give
           Super admin                         all departments    or revoke HOD
                                                                  access, manage
                                                                  course packs, collect
                                                                  submissions into
                                                                  course packs

                                                                                         2 / 19
Role     Who creates  Sign-in     Scope                Main jobs
HOD      the account
                      Email +     One department       Edit department
         Librarian    password                         pages, upload
                                                       syllabus and copies,
                                                       create staff logins,
                                                       send requests to the
                                                       librarian

Staff    Their HOD    Email +     Their own subjects   Publish study
                      password    in their department  material, create
                                                       submission requests,
                                                       view and download
                                                       submissions

Student  No account   USN on a    One submission       Read the question,
         No account   submission  request at a time    upload an answer, re-
Public                link                             upload a new version
visitor
                      None        Public pages only    Browse the site,
                                                       search the catalogue,
                                                       open course packs
                                                       marked public

Account rules

     An HOD account belongs to a department, not a person. When the HOD changes, the
     librarian moves the account to the new person, and pages and staff stay put.
     A staff member can belong to more than one department (shared faculty). Each
     department's HOD adds them separately.
     Revoking an HOD does not delete their staff or content. Staff keep working until the
     new HOD reviews them.
     First login forces a password change. Passwords can be reset by the role above, or by
     email reset.

Key user flows

The core loop runs across all four roles: access flows down from the librarian, and student
work flows back up into the library's course packs.

                                                                              3 / 19
core flow · 4 roles, 9 steps

The student's upload is the only step with no login, and it is the step that must never lose
data.
Other flows

  1. Librarian edits the website: open Website editor  pick a page  click text to edit or
     add a section  preview  Publish. Roll back from version history if needed.

  2. HOD updates the department page: log in  Department pages  edit sections or
     upload syllabus and copies  Publish (or Submit for approval if HOD-6 is on).

  3. Staff publishes study material: log in  pick a subject  drop files, tag type and unit
      Publish. Files appear in that subject's course pack.

                                                                                                                                                                                                                                                          4 / 19
  4. Student re-submits: open the same link  enter USN  upload again. A new version is
     saved and the earlier one is kept.

  5. New semester: the librarian rolls over the academic year. Last year's packs are
     archived read-only, and staff start fresh packs for the new year.

Functional requirements

P0 = needed for launch, P1 = within the first semester, P2 = later.

1. Public website

     WEB-1 (P0) A normal static-looking library site: top contact strip, logo header, menu
     bar (Home, About, e-Resources, Remote Access, Course Packs, Departments,
     Research Support, Ask a Librarian, Contact Us), banner with catalogue search, icon
     links, About, Quick links, News & events, Resources to follow, footer.
     WEB-2 (P0) Every page and section is rendered from the database, so nothing on the
     public site is hard-coded.
     WEB-3 (P0) A Login button at the top right opens four options: Librarian, HOD, Staff,
     Student submission.
     WEB-4 (P0) The Departments menu lists every department with a published page.
     WEB-5 (P0) The catalogue search box sends the query to the existing OPAC in a new
     tab.
     WEB-6 (P1) Course packs marked Public can be browsed by subject, semester and
     department. Packs marked Campus only need a college network or a login.
     WEB-7 (P1) Site-wide search over pages, notices and public course packs.

2. Login and accounts

     AUTH-1 (P0) One login page with tabs for Librarian, HOD and Staff (email +
     password). The Student tab only asks for a submission link or code.
     AUTH-2 (P0) Accounts are created by the role above: super admin  librarian  HOD
      staff. New accounts get an email invite with a one-time setup link (valid 72 hours).
     AUTH-3 (P0) Each role lands on its own dashboard after login. A user with no access
     to a page gets a 403, never a blank screen.
     AUTH-4 (P0) Forgot password by email. The role above can also force a reset.
     AUTH-5 (P0) Accounts can be disabled, never hard-deleted, so the audit trail keeps
     names.

                                                                                                                                                                                                                                                          5 / 19
     AUTH-6 (P1) Lock the account for 15 minutes after 5 failed logins.

3. Librarian: website editor

     CMS-1 (P0) Page list: create, rename, reorder in the menu, hide, delete (soft delete
     with 30-day restore).
     CMS-2 (P0) Section-based page builder: add, reorder (drag), duplicate, hide and
     delete sections. Section types: Text, Image, Banner, Video (upload or YouTube link),
     Gallery, Cards / icon links, Link list, Notice list, PDF or file embed, Button, Contact
     block.
     CMS-3 (P0) Click-to-edit text in a live preview, plus a side panel with each section's
     fields (text, image, link, visibility).
     CMS-4 (P0) Draft and Publish: edits are saved as a draft and go live only on Publish.
     Every publish is a version that can be rolled back.
     CMS-5 (P0) Media library: upload images, video and PDFs once and reuse them.
     Images are resized and compressed automatically.
     CMS-6 (P0) Edit the header, menu, footer and site settings (name, logo, colours,
     contact details, hours).
     CMS-7 (P1) Preview at desktop and phone widths before publishing.
     CMS-8 (P1) News & events: dated items with an expiry date, shown on the home page
     automatically.

4. Librarian: dashboard

     LIB-1 (P0) HOD access: list departments, give access (creates an HOD invite), revoke,
     resend invite, move an HOD account to a new person.
     LIB-2 (P0) Departments: create, rename and archive departments.
     LIB-3 (P0) Course packs: create, edit and remove course packs (subject, code,
     department, semester, scheme, visibility). Existing packs are imported at launch (see
     Release plan).
     LIB-4 (P0) Inside a course pack: add, reorder, rename and remove files and sections
     (Notes, PPTs, Question papers, Assignments, Model answers).
     LIB-5 (P0) Student submissions archive: every closed submission request across all
     departments, filterable by department, subject, staff and semester. Download a
     whole request as a ZIP.

                                                                                                                                                                                                                                                          6 / 19
     LIB-6 (P0) Add to course pack: pick submissions (one, several or all) from a request
     and add them to a chosen course pack section. Choose whether student USNs are
     shown or hidden.
     LIB-7 (P1) HOD requests inbox: requests sent by HODs (add to website, buy books,
     publish notice) with status Open, In progress, Done and a reply.
     LIB-8 (P1) Storage and backups page: disk used per department, last backup time and
     result, and alerts at 80% and 90% full.
     LIB-9 (P1) Activity log: who changed what and when, across the whole system.

5. HOD

     HOD-1 (P0) Department pages: create and edit pages under their department (for
     example Overview, Syllabus, Question papers, Faculty publications) with the same
     section editor as the librarian, limited to their department.
     HOD-2 (P0) Syllabus and copies: upload files (PDF, DOCX, PPTX, ZIP, video) tagged
     with type, semester and visibility (Everyone, Campus only, Staff only).
     HOD-3 (P0) Staff logins: create staff accounts for the department, assign subjects,
     disable, resend invite, reset password.
     HOD-4 (P0) See all course packs and submission requests in their department (read-
     only).
     HOD-5 (P1) Send a request to the librarian with a message and attachments, and track
     its status.
     HOD-6 (P1) Optional approval: when turned on, department page edits wait for the
     librarian's approval before going live.

6. Staff: study material

     MAT-1 (P0) Pick a subject (from the subjects the HOD assigned), then upload notes,
     PPTs, assignments, question banks or videos, tagged by type and unit.
     MAT-2 (P0) Each file can be shown to or hidden from students. Visible files appear in
     that subject's course pack for the current semester.
     MAT-3 (P0) Edit title, replace file (keeps the old version), delete.
     MAT-4 (P1) Short text posts (daily briefing) with attachments, shown in date order.

                                                                                                                                                                                                                                                          7 / 19
7. Staff: classroom submission requests

     CLS-1 (P0) Create a submission request: title, question text, optional question file(s),
     due date and time, allowed file types, max file size, and a late policy (block, or accept
     and mark late).
     CLS-2 (P0) Enrolled USNs: paste a list (comma or new line), upload a CSV, or copy the
     list from an earlier request. The portal validates the USN format and removes
     duplicates.
     CLS-3 (P0) Generate a link: a short unique URL (for example library.
     [college].edu/s/ss-a2 ) and a QR code, with Copy and Share buttons.
     CLS-4 (P0) Tracker: every enrolled USN with status (Submitted, Late, Pending), file
     name, number of versions, received time and upload log (device, IP).
     CLS-5 (P0) Download one file, all latest versions, or everything as a ZIP. Files are
     named USN_RequestCode_vN.ext .
     CLS-6 (P0) Close a request manually or automatically at the deadline (if late uploads
     are blocked). Closed requests become read-only and move to the librarian's archive.
     CLS-7 (P1) Edit a request (deadline, question) while it is open. Students see the latest
     question.
     CLS-8 (P1) Export the tracker as a CSV/Excel file.
     CLS-9 (P2) Reopen for one USN (extension for a single student).

8. Student submission flow

     STU-1 (P0) Opening the link shows the subject, request title, staff name and due date,
     then asks for the USN. No login, no OTP.
     STU-2 (P0) A USN that is not enrolled is rejected with "This USN isn't enrolled for this
     assignment. Ask your teacher."
     STU-3 (P0) After the USN, the student sees the question (text and question files)
     first, with a button to continue to upload.
     STU-4 (P0) Upload: one or more files, drag or tap, or take a photo on a phone. Type and
     size are checked before upload, with a progress bar and resume on a weak
     connection.
     STU-5 (P0) On success: a confirmation with file name, version and time received. The
     same USN can upload again; each upload is a new version and older versions are kept.
     STU-6 (P0) After the deadline: blocked, or accepted and marked Late, depending on
     the request's policy.

                                                                                                                                                                                                                                                          8 / 19
     STU-7 (P1) The confirmation page shows a receipt code the student can screenshot as
     proof.

9. Course packs (public side)

     CP-1 (P0) A course pack page per subject: description, staff, semester, and file
     sections. Files open in the browser or download.
     CP-2 (P0) Current semester material from staff appears automatically. Archived
     material is grouped by academic year.
     CP-3 (P1) Student work the librarian added appears in a "Sample answers" section,
     with USNs hidden by default.

10. Notifications

     NOT-1 (P0) Emails for: account invite, password reset, HOD request status change.
     NOT-2 (P1) A daily digest email to staff with new submissions on their open requests.
     NOT-3 (P1) Storage alerts to the librarian at 80% and 90% disk use.

Permissions

The server checks every request against this matrix. Hiding buttons in the UI is not
enough. "Own dept" means only the department the account belongs to; "own" means
only items that user created.

Action                   Librarian  HOD   Staff        Student (link)  Public
                         Yes        Yes   Yes          Yes             Yes
View public pages        Yes        No    No           No              No
                         All depts
Edit site pages, menu,   All depts  Own dept No        No              No
header, footer           Yes
                         All depts  Own dept No        No              No
Create or edit           Yes
department pages                    No    No           No              No

Upload syllabus and                 Own dept No        No              No
copies
                                    View own View own  No              View public
Give or revoke HOD                                                     packs
access                              dept  subjects

Create or disable staff
accounts

Create, edit, remove
course packs

                                                                                      9 / 19
Action                 Librarian    HOD        Staff       Student (link)  Public
                       Any pack     No                                     No
Upload study material  No           No         Own subjects No             No

Create submission      All (closed             Own subjects No
requests               requests)
                       Yes          Own dept,  Own         Own uploads, list No
View or download                    read-only  requests    only
submissions            No
                                    No         No          No              No
Add submissions to a
course pack                         No         No          Enrolled USN,   No

Upload an answer

                                                           open request

View the activity log  All          Own dept Own actions No                No

Storage and backup     Yes          No         No          No              No

settings

Data model

One relational database (PostgreSQL) holds the records. Files live on disk and the
database stores only their path and checksum. Every table has id , created_at ,
updated_at and created_by . Deletes are soft ( deleted_at ).

Entity                      Key fields                     Relations
                                                           belongs to Department (HOD);
User                        name, email,                   has many
                            password_hash, role            DepartmentMembership (staff)
                            (super_admin, librarian,
                            hod, staff), status (invited,  has one HOD user, many staff,
                            active, disabled),             pages, course packs
                            last_login_at                  joins staff to departments
                                                           (shared faculty)
Department                  name, code (e.g. ML), slug,    has many Section; has many
                            status                         PageVersion

DepartmentMembership user_id, department_id

Page                        title, slug, department_id
                            (null = site page),
                            menu_order, visibility,
                            status (draft, published)

                                                                                          10 / 19
Entity             Key fields                      Relations
Section
PageVersion        page_id, type, order, data      belongs to Page
MediaFile          (JSON: text, image ids,
Resource           links), hidden

Subject            page_id, snapshot (JSON), for rollback
StaffAssignment    published_by, published_at
CoursePack
CoursePackItem     original_name, stored_path,     used by sections, resources,
                   mime_type, size_bytes,          course packs
SubmissionRequest  sha256, uploaded_by,
                   department_id

                   department_id, title, type      HOD uploads
                   (syllabus, question paper,
                   lab manual, other),
                   semester, visibility,
                   media_file_id

                   name, code, department_id, has many StaffAssignment, one

                   semester, scheme                CoursePack per academic year

                   user_id, subject_id,            which staff teach which subject
                   academic_year

                   subject_id, academic_year,      has many CoursePackItem
                   title, description, visibility
                   (public, campus, hidden)

                   course_pack_id, section
                   (notes, ppt, question
                   papers, assignments,
                   sample answers), title,
                   order, media_file_id, source
                   (librarian, staff,
                   submission), visible

                   subject_id, staff_id, code      has many Enrollment,
                   (short link slug), title,       QuestionFile, Submission
                   question_text, due_at,
                   late_policy, allowed_types,
                   max_size_mb, status (open,
                   closed)

                                                                                    11 / 19
Entity          Key fields                   Relations
Enrollment                                   unique (request_id, usn)
Submission      request_id, usn              unique (request_id, usn, version)

HodRequest      request_id, usn, version,    HOD  librarian
                media_file_id, received_at,
AuditLog        is_late, ip, user_agent,     append-only
                receipt_code

                department_id, type,
                message, status, reply,
                attachments

                actor (user id or USN),
                action, target_type,
                target_id, details (JSON),
                ip, at

USN rule: stored upper-case and trimmed, checked against a configurable pattern
(default for this college: ^1MS\d{2}[A-Z]{2}\d{3}$ ). The pattern lives in settings, so a
scheme change needs no code change.

File storage, versions, logs and backups

All files live on the library server's disk under a fixed folder layout. Nothing is stored with a
third-party cloud service unless the college later chooses to add an offsite backup there.
Folder layout

/data/library/

site/media/                    images, videos, PDFs used on pages

departments/<DEPT>/resources/  syllabus, question papers, copies

coursepacks/<YEAR>/<SUBJECT>/  course pack files

submissions/<YEAR>/<DEPT>/<SUBJECT>/<REQUEST_CODE>/<USN>/v1.pdf, v2.pdf

Rules

     Never overwrite. A re-upload becomes the next version (v1, v2, ...). The tracker shows
     the latest; older versions stay downloadable.
     Safe names. Stored files are renamed to the pattern above. The original file name is
     kept in the database only. This blocks path tricks and clashes.

                                                                                           12 / 19
     Checksums. A SHA-256 is saved per file to catch corruption and spot exact
     duplicates.
     Upload log. Every upload records USN or user, time, IP, browser and device type, file
     size and result (accepted, rejected with reason).
     Limits. Default 50 MB per file and 5 files per submission, both adjustable per request.
     Allowed types by default: PDF, DOCX, PPTX, XLSX, JPG, PNG, ZIP, MP4.
     Scan. Every upload is checked with ClamAV before it is saved. Infected files are
     rejected and logged.

Retention

Data                    Kept for                     Then
Site pages and media    Until deleted, plus 30 days  Purged
Course pack files       Permanently                  Archived by academic year
Submissions added to a  Permanently                  Copied into the pack
course pack
Other submissions       [N] academic years           Librarian is warned 30 days
                        (librarian sets it)          before, then purged
Audit log
                        3 years                      Purged

Backups

     Nightly: database dump + incremental copy of /data/library to a second physical
     disk (restic or rsync).
     Weekly: an encrypted copy to a second location (another campus server or college
     cloud storage).
     Keep 7 daily, 4 weekly and 12 monthly snapshots.
     A restore test once per semester, recorded on the Storage page.

Sizing estimate (to confirm): students × submissions per semester × average file size. For
example, 4,000 students × 20 uploads × 3 MB  240 GB per semester before versions. Plan
for at least 2 TB of usable disk, plus the same again for backups.

Non-functional requirements

Security

                                                                                  13 / 19
     HTTPS everywhere (Let's Encrypt or the college certificate). HTTP redirects to
     HTTPS.
     Passwords hashed with Argon2id or bcrypt (cost  12). Sessions in secure, HttpOnly
     cookies that expire after 8 hours idle.
     Every endpoint checks role and department scope on the server (see Permissions).
     Student uploads: rate limit of 10 uploads per USN per request per hour, and 60 per IP
     per hour. A link code can't be guessed (at least 6 random characters).
     Uploaded files are never served from the web root or executed. Downloads go
     through the app, which checks permission, and are sent with Content-Disposition:
     attachment for non-images.
     Rich text from the editor is sanitised to block script injection (XSS). Forms carry CSRF
     tokens.
     Known gap, accepted: with USN-only submission, someone who knows a classmate's
     USN could upload as them. Never-overwrite versions plus the upload log make this
     visible and reversible.

Performance

     Public pages load in under 2 seconds on a 4G phone. Pages are cached and images
     served in WebP at sensible sizes.
     Dashboards respond in under 1 second for 95% of requests.
     Must handle about 300 students uploading in the last 10 minutes before a deadline
     without errors: chunked, resumable uploads, and the deadline is checked when the
     upload starts, not when it finishes.

Availability

     Target 99% uptime during the semester. Planned maintenance only on Sundays or
     after 10 PM.
     A health check page plus an alert email to the librarian and IT if the site or the backup
     job fails.

Usability and accessibility

     Works on phones from 360 px wide. The student flow is designed for phones first.
     WCAG 2.1 AA: keyboard navigation, labels on every field, text contrast of 4.5:1, alt text
     required for images in the editor.
     English for v1. The text is kept in translation files so Kannada can be added later.

Maintainability

                                                                                                                                                                                                                                                        14 / 19
     One codebase and one server, deployed with Docker Compose. Setup and restore
     steps are documented in a README the college IT team can follow.

Architecture and tech stack

The whole system runs as one app plus a database on a single library server, packaged
with Docker Compose. That keeps it cheap to run and simple for college IT to maintain.

system architecture · one server

Every request passes through Nginx to one app. The app writes records to PostgreSQL
and files to the library disk, and a nightly job copies both to backup.
Recommended stack

                                                                                                                                                                                                                                                        15 / 19
Layer            Choice                    Why                      Alternative
Frontend +
API              Next.js (React,           One codebase for the     Django + HTMX
                 TypeScript)               public site and all      (faster to build admin
Page builder                               dashboards; server-      screens, weaker for
                                           rendered pages load      the drag-and-drop
Database                                   fast                     editor)

Auth             Puck (open-source         Gives the Wix-style      Custom editor
                 React page builder)       section editor without   (months of work)
Uploads                                    building one from
                                           scratch
Background
jobs             PostgreSQL + Prisma       Relational data with     MySQL
Virus scan       ORM                       strict permissions;
Web server                                 migrations
Backups
                 Auth.js (credentials) or  Email + password roles,  Django auth
                 Lucia, with Argon2        sessions in cookies
                 hashing

                 tus resumable uploads     Survives weak mobile     Plain multipart (fails
                 (tus-js-client +          networks and deadline    on big files and bad
                 @tus/server)              rushes                   networks)

                 BullMQ + Redis            ZIP builds, emails, virus Cron scripts
                                           scans, cleanup

                 ClamAV                    Free, runs on the same   None (risky)
                                           server

                 Nginx                     HTTPS, caching, rate     Caddy (automatic
                                           limits                   HTTPS)

                 restic                    Encrypted,               rsync + tar
                                           deduplicated
                                           snapshots

Main API routes

                                                                                            16 / 19
Auth        POST /api/auth/login | /logout | /forgot | /reset

Users       GET/POST /api/users         PATCH /api/users/:id (disable,

reset)

Departments GET/POST /api/departments   PATCH /api/departments/:id

Pages       GET/POST /api/pages         PUT /api/pages/:id/draft POST

/api/pages/:id/publish

Media       POST /api/media (tus)       GET /api/media/:id (permission-

checked download)

Resources   GET/POST /api/departments/:id/resources

Course packs GET/POST /api/coursepacks  POST /api/coursepacks/:id/items

Requests    GET/POST /api/requests      PATCH /api/requests/:id (close,

edit)

Enrollment  PUT /api/requests/:id/usns  (paste or CSV)

Submissions GET /api/requests/:id/submissions GET .../zip

Public link GET /s/:code POST /s/:code/usn POST /s/:code/upload (tus)

Archive     POST /api/coursepacks/:id/from-submissions

Audit       GET /api/audit

Release plan

The plan takes about 16 weeks for 1 to 2 developers working part time, in five phases. Each
phase ends at a gate that must pass before the next one starts. The week counts are
estimates to check against the team's real capacity.

release plan · 5 phases, 5 gates

Phase 3 carries the most risk because it is the only part used by hundreds of students at
once, so it ends with a live pilot instead of a demo.
Trade-offs

                                                                                                                                                                                                                                                        17 / 19
Choice       Option A                     Option B               Recommendation
                                                                 Website first: everything
What ships   Website + CMS first          Classroom first        else builds on pages, roles
first        (librarian sees value,       (staff and students    and storage
             lower risk)                  see value sooner)      Puck

Page editor  Puck (ready-made, less       Custom drag-and-       USN only, with versions
             control over every           drop (full control, 6  and logs (decided)
             detail)                      to 8 extra weeks)
                                                                 College server, as the
Student      USN only (zero friction,     USN + email OTP        brief requires
identity     small impersonation          (secure, slower,
             risk)                        needs student          Current semester at
                                          emails)                launch, the rest as a P1
                                                                 batch
Hosting      College server (data         Cloud VPS (easier
             stays on campus,             ops, monthly cost,
             college IT must              data leaves campus)
             maintain it)

Existing     Import everything at         Import the current
course       launch (complete, slow)      semester only (fast,
packs                                     partial)

Launch checklist

     Existing site content and current-semester course packs imported
     All HOD accounts created and invites sent
     Backup and restore tested on the real server
     Load test: 300 uploads of 10 MB within 10 minutes
     Short how-to guides for librarian, HOD, staff and students

Decisions and open questions

Decided

Decision                                  Why

Students submit with USN only, no OTP or  Fastest for students; misuse is unlikely and
password                                  stays traceable through versions and logs

                                                                                        18 / 19
Decision                                    Why
                                            Stops typos and outsiders without needing
Teachers enroll USNs per request, so only   student accounts
enrolled USNs can upload                    No work is ever lost

Re-uploads create new versions; nothing is  Settles disputes
overwritten
                                            The college owns and keeps its data
Every upload is logged with time, IP and    Matches the college hierarchy
device
                                            One system with the library website and
All files stay on the library server        course packs, under the library's control

Four login types: Librarian, HOD, Staff,
Student submission

Custom build, not Moodle or Google
Classroom

Open questions

     Is the target the existing library website domain (replacing it), or a new subdomain at
     first?
     Which server will host it (CPU, RAM, disk size), and who in college IT owns it?
     How many students and departments are there, to confirm the storage plan?
     When student work goes into a course pack, is it selected best answers or every
     submission? Are USNs shown or hidden?
     How long are non-selected submissions kept: one year, until graduation, or
     permanently?
     Should HOD page edits need the librarian's approval before going live (HOD-6)?
     Does the OPAC search accept a query in its URL so the banner search can hand off to
     it?
     Is there a college SMTP server for invite and reset emails, or should a mail service be
     used?
     Where do the existing course packs and question papers come from for the launch
     import, and in what format?

                                                                                       19 / 19
