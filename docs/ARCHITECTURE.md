# MSRIT Library: architecture and ownership

Read this, `AGENTS.md` (Next.js 16 differs from older versions: read `node_modules/next/dist/docs/` before using an API) and the PRD
(`docs/PRD.md` is a text copy if present) before changing anything.

## Stack as built
Next.js 16 App Router, React 19, Tailwind v4, TypeScript. Drizzle ORM on PostgreSQL (`DATABASE_URL`) or, when unset, an in-process
Postgres (PGlite in `.data/pglite`) for local work. Own server-side sessions (cookie `lib_session`, SHA-256 of the token stored), Argon2id.
Files live on disk under `LIBRARY_DATA_DIR`, never in `public/`. See `docs/PRD_GAPS.md` for where this differs from the PRD.

## Foundation (already written, do not rewrite; extend only through the owner or ask)
| File | Purpose |
|---|---|
| `src/db/schema.ts` | Every table. Add columns/tables only if you must, then `npm run db:generate` (a new numbered SQL file; never edit old ones) |
| `src/db/index.ts` | `const db = await getDb()`; `import { schema } from "@/db"` |
| `src/lib/permissions.ts` | `can.*` matrix, `isLibrarian`, `auditScope`, `ROLE_HOME`. Call `ensure(can.x(actor, ...))` in every action and route handler |
| `src/lib/auth/guards.ts` | `requireActor()`, `requireRole([...])`, `getActor()`, `ensure(ok)`, `assignedSubjectIds(userId, year)` |
| `src/lib/auth/tokens.ts` | `createAuthToken`, `sendInvite`, `sendReset` (returns `{delivery, link}`; show the link to the inviter when delivery is not email) |
| `src/lib/auth/password.ts` | `hashPassword`, `passwordProblem` |
| `src/lib/audit.ts` | `audit({actor, action, targetType, targetId, departmentId, details, ip})` on every write |
| `src/lib/settings.ts` | typed settings, `currentAcademicYear()`, `academicYearOf()` |
| `src/lib/storage.ts` | `storeFile/storeBuffer`, `dirs.*`, `fileResponse`, `uploadProblem`, `magicMatches`, `diskUsage`, `folderSize` |
| `src/lib/scan.ts` | `scanFile(path)` (ClamAV). Call it before a submission or resource is accepted |
| `src/lib/mailer.ts` | `sendMail`, `appUrl()`; dev writes `.data/outbox.jsonl` |
| `src/lib/usn.ts`, `ids.ts`, `request-meta.ts` | USN normalise/validate, short codes, IP/device |
| `src/components/ui.tsx` | `Button`, `LinkButton`, `Field`, `Input`, `Select`, `Textarea`, `Card`, `PageHeading`, `Alert`, `Tag`, `EmptyState`, `TableWrap`, `fmt*` |
| `src/components/app-shell.tsx`, `src/lib/nav-config.ts` | Dashboard frame and per-role menu |
| `src/app/dashboard/layout.tsx` | Signed-in gate plus shell. Role layouts: `dashboard/{admin,librarian,hod,staff}/layout.tsx` |

Super admin is a superset of librarian (`isLibrarian` is true for both).

## Rules for every page and action
1. Server actions and route handlers re-check the actor on every call. Hiding a button is never the check. Return `forbidden()` (403 page) for no access.
2. Scope data by department/subject on the server (`can.*`, `assignedSubjectIds`). Never trust an id from the client.
3. Soft delete (`deletedAt`) for rows; never delete audit rows. Filter `deletedAt is null` in reads.
4. Audit every write with a dotted action name. Student uploads use `actor: { name: usn }`.
5. Validate input with `zod`. Escape nothing by hand: render through React only. No `dangerouslySetInnerHTML` except sanitised output you wrote and tested.
6. File downloads go through a route handler that checks permission and uses `fileResponse` (nosniff, sandbox CSP, attachment for non-safe types).
7. Design: the existing library site look. Indigo `#201e3e` band, plum (`rose`) actions, orange accent, Georgia headings via `font-display`, Montserrat UI via `font-ui`, Source Sans body.
   Square-ish corners (max 6px), no glows, no gradient text, no pills, no eyebrow labels, no em dashes in visible copy. Mobile first, 44px touch targets, visible focus, real labels.
8. Plain language for a non-technical librarian. Error messages say what to do next.

## Workstreams and route ownership
Only edit files you own. If you need something from another owner's area, use its exported function or leave a note in your final report.

**A, CMS and public site** (`cms`)
`src/app/(public)/**`, `src/components/public/**`, `src/components/cms/**`, `src/lib/cms/**`, `src/app/dashboard/pages/**`, `dashboard/media/**`, `dashboard/site/**`,
`src/app/files/site/**`, `scripts/seed-site.ts`. Exports needed by others: `getPublishedPage(slug, deptCode?)`, `departmentMenu()`.
Public header has the Login control with four choices (Librarian, HOD, Staff, Student submission) linking to `/login?as=...`.
The public frame (`site-chrome.tsx`, `nav-menus.tsx`, `nav-data.ts`, `public-site.css`) and the home page (`src/components/public/home/`, content in `src/content/home-data.ts`) follow the "Heritage Indigo" design. The home page is purpose-built, not a CMS page. The menu bar comes from the `site.nav` setting (`NavItem[]`: label, optional href, optional groups of links shown as a dropdown panel); when it is empty the published page menu plus `site.menuLinks` is used. Course packs, Departments and the `site.topLinks` ("Quick links") are always added. The orange bar shows the latest news items, or fixed highlights when there are none.

**B, accounts, departments, HOD** (`accounts`)
`src/app/dashboard/admin/**`, `dashboard/librarian/{page,departments,hod-access,hod-requests,rollover,storage}/**`, `dashboard/activity/**`,
`dashboard/hod/{page,resources,subjects,staff,librarian-requests}/**`, `src/app/files/resource/**`, `src/lib/accounts/**`.

**C, material and course packs** (`material`)
`src/app/dashboard/staff/{page,material}/**`, `dashboard/librarian/course-packs/**`, `dashboard/hod/course-packs/**`, `src/app/(public)/course-packs/**`,
`src/app/files/pack/**`, `src/lib/packs/**`, `scripts/seed-material.ts`. Exports needed by others: `addItemToPack(...)` (used by the archive).

**E, classroom** (`classroom`)
`src/app/dashboard/staff/requests/**`, `dashboard/hod/requests/**`, `src/app/s/**` (student flow), `src/app/api/uploads/**`, `src/app/files/submission/**`,
`src/lib/classroom/**`, `scripts/seed-classroom.ts`, `scripts/close-expired.ts`.

**F, archive and operations** (`archive`, later)
`src/app/dashboard/librarian/archive/**`, notifications and digest, retention purge, `deploy/` (Docker Compose, Nginx, restic), README for college IT.

## Running without stepping on each other
- One PGlite folder can be opened by one process. Give each dev server its own copy:
  `cp -r .data/pglite .data/pglite-<you>` then `PGLITE_DIR=.data/pglite-<you> LIBRARY_DATA_DIR=.data/library-<you> NEXT_DIST_DIR=.next-<you> npx next dev -p <port>`.
  Ports: A 3301, B 3302, C 3303, E 3304. Never use 3300 or 3000-3200.
- Demo password for all seeded users is `Library@2026demo` (see `scripts/seed.ts`). To re-seed your copy:
  `PGLITE_DIR=.data/pglite-<you> npm run db:seed`.
- Typecheck with `npx tsc --noEmit`; other people's unfinished files may fail. Ignore errors outside your files, fix everything in yours.
- Screenshots: use the local `playwright-core` script pattern (see `scripts/shot.js` in `D:/New folder/msrit-library-templates`), not a browser MCP tool.
- Stop only the dev server you started, by its process id.

## Website editor (click to edit)

`/dashboard/pages/[id]` renders the real page with the same section renderers as the public site (`src/components/public/sections.tsx`). The editor passes `ctx.edit` (an `EditApi`, see `src/lib/cms/render-ctx.ts`); when it is set, text becomes `EditText` (contentEditable, commits on blur, Escape reverts), long text opens `EditRich`, pictures open the media picker, and list items get move/remove/add controls. All changes go through one `mutate` in `src/components/cms/page-editor.tsx`, which keeps an undo/redo stack (60 steps) and autosaves the draft with the existing hash conflict check. Visitors never receive the edit code paths. The sections list, page settings and history live in a side drawer.

## Tables, section anchors, home page, questions

- **Table section** (`table` in `src/lib/cms/sections.ts`): caption, column headings, rows, optional row headings. Renders a real `<table>` with `scope`, a caption and horizontal scroll on narrow screens. The importer turns fee, timing, committee and subscription lists into tables.
- **Anchors**: every section may carry `anchorId` (sanitized by `toAnchor`); `PageBody` renders it as the section's `id`, so in-page links (`#case-databases`) work. In the editor it is the field "Link name for this section".
- **Home page** (`site.home` setting, schema and defaults in `src/lib/cms/home-config.ts`, read by `getHomeConfig`): hero text and buttons, quick links, orange-bar notices, numbers, services, resource logos, the Ask-Sathne call-out, and the order and visibility of sections. Defaults equal the old fixed content, so nothing changes until the librarian saves. Editor: Dashboard > Home page (`/dashboard/site/home`); saving writes an audit entry (`home.update`) and refreshes `/`.
- **Documents**: the old Wix PDFs and spreadsheets are stored as media (kind `site`, served at `/files/site/<id>`) and linked from the pages that used them; `scripts/content/documents-manifest.json` records URL, title, type, size and sha256.
- **Ask a librarian**: `/ask-a-librarian` shows the editable page, then the form (`src/components/public/ask-form.tsx`, action in `src/lib/ask-actions.ts`: honeypot, per-IP and per-email throttle, strict validation, stored in `ask_librarian_questions`, mail to `site.contact.email` plus a confirmation to the asker). The librarian lists and marks them answered at `/dashboard/librarian/questions`.

