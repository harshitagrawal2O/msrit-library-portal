# Sathne: assistant, key rotation, VTU remote access

Sathne is the library's AI assistant on the public site. It answers from the published pages, the opening hours and the library
settings, can take a visitor to a page, can e-mail a question to the librarians (after the visitor approves), and can search the
VTU Consortium e-resources for a visitor who has signed in to VTU. The chief librarian replaces its Groq key every week on a
dashboard page.

## Where things are
| Area | Files |
|---|---|
| Model, prompt, tools | `src/lib/sathne/agent.ts`, `tools.ts`, `knowledge.ts`, `pages.ts`, `fallback.ts`, `credentials.ts`, `types.ts` |
| Chat route (streaming) | `src/app/api/sathne/chat/route.ts` |
| Widget (public site only) | `src/components/sathne/*`, mounted in `src/app/(public)/layout.tsx` |
| Groq key store and page | `src/lib/sathne/key.ts`, `actions.ts`, `src/app/dashboard/librarian/sathne/page.tsx`, banner `src/components/accounts/key-banner.tsx` |
| Reminder e-mail | `src/lib/jobs/sathne-key.ts`, called from `scripts/worker.ts` |
| VTU | `src/lib/vtu/{client,parse,session}.ts`, `src/app/api/vtu/{login,logout,status,search}/route.ts`, `src/components/sathne/vtu-cards.tsx`, `src/app/(public)/remote-access/page.tsx` (redirect) |
| Shared helpers | `src/lib/secret-box.ts` (AES-256-GCM + HKDF), `src/lib/rate-limit.ts` |

## How a chat turn works
1. The widget posts the last 24 messages and the current page path to `/api/sathne/chat`.
2. The route refuses cross-site posts, bodies over 60 KB, messages over 1,000 characters and more than 30 turns per client per 10 minutes.
   A message that looks like a password, API key or card number is answered with a fixed warning and never reaches the model, a tool or a log.
3. The key is the stored (encrypted) key, then `GROQ_API_KEY`. With neither, or with `SATHNE_MODE=rules`, or when the model fails
   before it has produced anything, the rules-based fallback answers from the same data (site search, hours, contacts, library team,
   VTU pointers).
4. Model: Groq through AI SDK 6 `ToolLoopAgent`, models tried in turn (`openai/gpt-oss-120b`, `openai/gpt-oss-20b`,
   `llama-3.3-70b-versatile`), at most 6 tool steps, 900 output tokens. A model that returns an error is skipped for 15 seconds.
5. The system prompt limits Sathne to the library, tells it to answer only from tool results, link only URLs from tool results, and
   never to ask for or accept a password.

Free Groq accounts allow 8,000 tokens per minute per model. A turn with tools costs roughly 2,500 to 5,000 tokens, so a few quick
questions in a row can fall back to the rules-based answers. A paid Groq tier removes this.

### Tools (all read-only except the approved question)
`searchSite`, `readPage` (published public pages only, flattened from the published snapshot, never drafts), `getOpeningHours`,
`getLibraryInfo`, `searchCatalogue` (builds a link to the Koha OPAC search; the catalogue is not scraped, so Sathne cannot see
availability), `findPerson` (reads the published `/about-library-team` page), `openPage` (only published paths and a few fixed
shortcuts; the widget navigates), `makeReminder` (a Google Calendar link the visitor clicks),
`sendQuestionToLibrarian` (needs the visitor's explicit Send click; mail goes to `site.contact` e-mail with the visitor as
reply-to; limited to 3 per client per 10 minutes; the audit row stores only the category and length),
`searchRemoteAccess`, `remoteAccessLink`. Submissions, USNs, staff accounts and admin data are not reachable from any tool.

### Opening the widget from elsewhere
`openSathne({ prompt?, tab? })` (`tab: "remote"` adds the VTU sign-in card) from `components/sathne/open.ts`, the `AskSathne` link component (used by the home page buttons), or
a URL hash: `#sathne`, `#sathne=<question>`, `#sathne-remote`.

## Groq key rotation (chief librarian and super admin only)
Page: Dashboard, System, Sathne assistant key (`/dashboard/librarian/sathne`).
- Settings: `sathne.groq_key_enc` (AES-256-GCM, key derived with HKDF-SHA256 from `SESSION_SECRET`, purpose `sathne-groq-key`),
  `sathne.groq_key_set_at`, `sathne.groq_key_last4`, `sathne.rotation_days` (7), `sathne.rotation_reminded_at`.
- Status: OK under 7 days, DUE from day 7, OVERDUE after day 10. The page shows the status, the last four characters, the date it was
  set and a form (password field, never echoed back). "Test key" makes one tiny Groq request and shows pass or fail. "Test and replace key"
  tests the pasted key first and saves it only if Groq accepts it.
- Every replace and test writes an audit row (`sathne.groq_key.replace`, `sathne.groq_key.test`) with the last four characters only.
- A banner appears on the librarian and administrator home pages when DUE or OVERDUE.
- `scripts/worker.ts` e-mails the active librarian account (the super admin if there is none) when the key is DUE, and once more if it
  becomes OVERDUE. The last reminded state is stored with the key's set-at date, so running the worker every few minutes sends one
  mail per state per key. In development the mail is written to `.data/outbox.jsonl`.
- Runbook: create a key at console.groq.com, paste it on the page, press Test and replace key, delete the old key at Groq.
- `SESSION_SECRET` must be set in production (the app refuses to decrypt without it). If it is changed, the stored key cannot be read:
  Sathne falls back to `GROQ_API_KEY` or the rules-based answers until a new key is pasted.

## VTU Consortium remote access
The VTU platform is MapMyAccess (`https://access.vtuconsortium.com`, library `/msrit`). Everything goes through this server to that one
fixed host; no URL or host comes from a visitor, so there is no request forgery path.

### One panel
There is a single chat thread, no tabs. VTU sign-in, search results and the browser sign-in step all appear inside it.
- Sign-in card: shown inline when Sathne's search tool returns `needsLogin` (not signed in, or the VTU session expired), when the
  reader taps the "Search remote access" starter chip while signed out, or when the page opens with `#sathne-remote`. It has the VTU
  e-mail and password (own VTU login, autocomplete off) and a plain note. These cards are local to the browser and are never sent to the model.
- After sign-in the header shows "VTU: signed in as NAME" with Sign out, and the chat carries on. If the reader came from the chip,
  the pending search runs straight away. Sign out clears the VTU cookie here and the browser flag below.
- Results are drawn as one compact card per publisher (counts, top results, "See the full VTU search"). Sathne itself only writes
  a short summary and does not repeat the links.
- `/remote-access` is only a redirect to `/#sathne-remote` (the public menu item still points at it).

### Server side
- Sign in: `POST /api/vtu/login` forwards the e-mail and password once to `/mma-auth/MapMyAccess-login`. A wrong password answers
  HTTP 422 "Invalid Credentials." (seen live). The password is not stored, logged, put in an audit row, URL or error message, or
  returned. In the browser it lives only in the input field, which is cleared as soon as the request is sent (no React state, no
  storage). 5 failed sign-ins per client per 15 minutes, then a 15 minute lock.
- Session: only the upstream cookies are kept, sealed (AES-256-GCM, purpose `vtu-session`, compressed) in the `vtu_session` cookie:
  httpOnly, SameSite=Lax, Secure in production, 4 hours (same as upstream). Nothing is stored in the database. `POST /api/vtu/logout`
  clears it. `GET /api/vtu/status` returns the greeting name only.
- Search: Sathne's `searchRemoteAccess` tool calls `vtuFederatedSearch` with the `vtu_session` cookie of the chat request (the cookie
  contents never go to the model): counts first (`/msrit/fsscounter`), then each publisher (`/msrit/fss`, in parallel, 25 second limit
  each). Per publisher: `id`, `name`, `count`, `results` (title, publisher, type, date, authors, doi, issn, url, abstractSnippet up to
  400 characters) and `status` `ok | empty | timeout | unavailable | link_only`. HTML is parsed with `cheerio`. Full-text files are never
  fetched; only proxied links on `*.access.vtuconsortium.com` or doi.org are kept. The tool is limited to 20 per minute per client.
  `POST /api/vtu/search` (same engine, NDJSON stream) is kept as a plain API; the widget does not use it.
- Expired session: any 301/302/303/307/308/401/403 from upstream, or a sign-in page, is "session expired". The tool returns
  `needsLogin` and the thread shows the sign-in card again. Verified live: a request with bad cookies gets 302 to the VTU home page.
- Sathne never asks for a password, and the credential guard (client and server) stops any message that looks like one.

### IEEE Xplore and ScienceDirect
VTU's combined search does not index these two: the counter gives no count and `/fss` falls back to open-access DOAB book records.
Their servers also answer automated requests with HTTP 418, so they are not scraped. They are returned with status `link_only` and a
deep link that opens each publisher's own search through the VTU proxy, shown as "Search on IEEE Xplore / ScienceDirect (opens in VTU)"
with one line saying the combined search does not cover them. Sathne mentions this in its summary.
- `https://ieeexplore-ieee-org.access.vtuconsortium.com/search/searchresult.jsp?queryText=<kw>&newsearch=true`
- `https://www-sciencedirect-com.access.vtuconsortium.com/search?qs=<kw>`

Both were opened from the cards in a browser that was signed in at VTU and showed real search results. No other publisher has a deep
link; their results come from the combined search. The two are defined in `LINK_ONLY` in `src/lib/vtu/parse.ts`.

### Opening an article: signing in at VTU in this browser
VTU's cookie belongs to VTU's domain, so this site cannot set it. Result links open on `*.access.vtuconsortium.com`; without a VTU
sign-in in that browser they redirect to the VTU sign-in page (seen live). The widget handles this in plain steps:
- A per-tab flag in `sessionStorage` (`sathne:vtu-browser`, valid 4 hours) records that the reader confirmed they are signed in at VTU
  in this browser. It holds only a timestamp.
- Tapping a VTU link while the flag is unset is intercepted. An inline card says "Sign in at VTU in this browser first (stays valid
  for 4 hours)" with "Open VTU sign-in" (opens `https://access.vtuconsortium.com/msrit` in a new tab) and "I'm signed in, open the
  article" (sets the flag and opens the original link in a new tab with `noopener`). With the flag set, links open directly.
- After a widget sign-in succeeds, a one-tap "Also sign in at VTU in this browser" button opens the same VTU page.
- Widget Sign out clears the flag. The widget never keeps the VTU password after the request, so it cannot sign the reader in at VTU.
- Seen live: with the flag unset a click did not open a tab and showed the card; after "I'm signed in" the article opened through VTU.
  The flag is the reader's word; if it is wrong, VTU shows its own sign-in page.

### Things observed live that the code accounts for
- For unsupported publishers, and now and then for a supported one (seen for Cambridge, Emerald and Springer), VTU answers `/fss`
  with open-access DOAB records or nothing. DOAB-only results are retried once, then dropped and the publisher is shown as
  `unavailable` with a note, so nothing is shown under the wrong publisher name. Searching again usually fills it in.
  Whether a failed publisher is flagged with `.publisherUnavailable` text was not observed; the parser treats text or a visible flag as
  unavailable (covered by a test on handwritten markup, not a real failure).
- Dates and ordering are exactly what VTU returns (some dates are in the future, relevance is VTU's).
- The publisher list is fixed in `src/lib/vtu/parse.ts` (`PUBLISHERS`); it was not fetched live from the page.

## Security notes
- Never log or render the Groq key. The only place it is decrypted is `getGroqKey()`, called when building the model client.
- Never put VTU credentials in files, tests, fixtures, docs or audit logs. Unit tests use scrubbed fixtures
  (`src/lib/vtu/__fixtures__`, only the result markup) and no network.
- Rate limits are in memory per server process (`src/lib/rate-limit.ts`). Behind nginx with `TRUST_PROXY=1` the client is the forwarded
  IP; without it the user agent is the bucket.
- Chat history is sent by the browser. Tool approvals are signed with a secret derived from `SESSION_SECRET`, so an "approved" send
  cannot be forged.

## How to test
- `npx tsc --noEmit` and `npm test` (parser on fixtures, link-only deep links, key state, sealing, session cookie, credential guard, rate limiter).
- Chat: open the public site, press Ask Sathne, try "Is the library open now?", "Who is the chief librarian?", "Take me to the course packs".
  Without any key the answers come from the rules-based fallback (`SATHNE_MODE=rules` forces it).
- Key page: sign in as the librarian, open Sathne assistant key, paste a key. A wrong key is refused after one Groq call.
- VTU: open Sathne, tap "Search remote access", sign in with your own VTU account in the card, and read the cards; also try a topic in chat.
  To test expiry without waiting 4 hours, replace the `vtu_session` cookie with a sealed value holding bogus upstream cookies.
- Reminder: set `sathne.groq_key_set_at` to 8 days ago, run `npm run worker`, read `.data/outbox.jsonl`; run it again and no second mail appears.
