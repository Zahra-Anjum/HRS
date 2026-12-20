# Changes — AI chatbot + evidence file uploads

## Security audit

- **Committee list** (`GET /api/committees`) now needs the Registrar or a committee member. Before, any signed-in account (including students) could read every committee and its member names.
- **Dev-only mail catcher removed** (`maildev`, `npm run mail`, `dev:all`). Email still falls back to the console in development.
- **Dependencies updated.** Frontend: 0 known vulnerabilities. Mobile: 0 high or critical. Backend: nodemailer 10.x, Mongoose 9.13.6, node-cron 4.6.0, and 0 audit vulnerabilities (see SECURITY_AUDIT.md).
- **Full write-up** in `SECURITY_AUDIT.md`: what was checked, what was changed, open items, and the production checklist.

## Mobile app polish

- **Real app icon and splash.** The icon, adaptive icon and splash were a generic grey user silhouette. They are now the university seal (cropped to a circle) on the web app's navy and paper colours.
- **Matching typography.** Native headings and the HRS UOK wordmark use the same serif face as the web headings (Georgia on iOS, serif on Android).

## Review pass: docs, configuration, structure and tests

- **Docs corrected.** The setup and chatbot notes now name the Google Gemini API and `GEMINI_API_KEY`. The README no longer lists route guards as missing: protected pages use `ProtectedRoute` with role checks.
- **Demo password aligned.** `SEED_PASSWORD=Password123!` is set in `backend/.env.example` and is the seed fallback, so the README login details work as written.
- **Config file repaired.** `backend/.env.example` had a malformed `SEED_PASSWORD` line; it is now a proper assignment.
- **Dead mock data removed.** The shared constants (statuses, categories, departments, respondent roles) moved to `frontend/src/data/constants.js`. The sample-record file `mockData.js` was unused and is deleted.
- **Faster first load.** Page components are lazy-loaded. The main bundle fell from about 730 kB to about 260 kB and the build no longer warns about chunk size.
- **Frontend tests added.** Vitest + Testing Library cover `ProtectedRoute` (signed-out, right role, wrong role, no role rule). Run with `npm test` in `frontend/`.
- **Lint covers the whole frontend.** Config files get Node globals.


## Setup after pulling these changes

```bash
npm run install:all          # installs the new backend dependencies: multer, pdfkit
```

In `backend/.env`:

```
GEMINI_API_KEY=...                     # from https://aistudio.google.com/apikey (blank = built-in replies)
EVIDENCE_ENCRYPTION_KEY=some-long-random-string   # set ONCE, never change after files exist
```

Then `npm run dev` as usual.

---

## 1. Evidence files (photos, PDFs, documents, recordings)

**Problem:** the "File a report" form only sent file *names* to the backend; the
files themselves were never uploaded, so admin had nothing to view.

**Now:**

- The report is created first, then the real files are uploaded to
  `POST /api/complaints/:id/evidence` (multipart, field `files`).
- Files are encrypted with AES-256-GCM before being written to
  `backend/uploads/evidence/<caseId>/`. They are never served statically.
- `GET /api/complaints/:id/evidence/:fileId` decrypts and returns a file
  (`?download=1` forces a download). Allowed: Admin, Committee member, and
  the named reporter. HODs and other users get 403.
- Anonymous reports: creating a complaint returns a short-lived
  `evidenceUploadToken` bound to that case, so an anonymous reporter can
  attach files without their identity being stored on the case or in the
  audit log.
- Allowed types: JPG, PNG, GIF, WEBP, HEIC, PDF, DOC/DOCX, TXT, common audio
  and video. SVG/HTML are rejected (they can contain scripts). 25MB per
  file, 10 per upload, 20 per case.
- Uploads add a timeline entry; every admin/committee view is audit-logged.
- Admin case page: photo thumbnails, full-screen viewer (images, PDF, audio,
  video, text) with next/previous, and downloads for every file.
- Old seed data (label-only evidence) still displays as before.

## 2. AI chatbot

- `POST /api/assistant/messages` now uses the Google Gemini API (see the Gemini note in section 7).
- Answers are grounded in live data: institution settings, SLA days,
  categories, departments, committee guidelines and FAQ (cached 60s).
- Signed-in reporters can ask about their own named cases (status/deadline
  only — descriptions and evidence are never sent to the AI).
- Replies in English, Urdu or Roman Urdu; remembers the last 10 turns.
- Crisis messages always get the fixed counselling response instantly and
  never wait on the API.
- No API key, timeout or API error → automatic fallback to the original
  keyword replies.
- Limits: 2000 characters per message, 20 messages/minute per IP.

## 3. Case documents (PDF)

The "Documents" panel on the admin case page now works:

- **Case summary (PDF)** — `GET /api/complaints/:id/documents/summary`.
  Letterhead, all case details, description, every evidence item, the full
  timeline, and an appendix with the evidence **photos embedded** (JPG/PNG).
  Opens in an in-page viewer with a Download button.
- **Decision letter** — `GET /api/complaints/:id/documents/decision-letter`.
  Available once a case is Resolved (or under appeal): finding, recorded
  outcome, appeal deadline (Senior Review Panel), confidentiality notice,
  and signature lines for the committee Chairperson and the HRS admin.
- Admin and Committee members only; each generation is audit-logged.
  Anonymous complainants are never named in either document.
- Standard PDF fonts are Latin-only, so Urdu-script text is shown as
  "[non-Latin text — view in portal]" instead of garbled characters.

## 4. Committee members typed in by the admin

- "Form a new committee" no longer picks the chair from a fixed list of
  existing accounts. The admin types the Chairperson and every member
  (name, role, department). At least 3 members incl. a Chairperson are
  required (HEC Sec. 4). Existing account names are still offered as
  suggestions while typing.
- A typed name that matches exactly one Committee-member account is linked
  to it automatically ("portal account linked"), so that person sees the
  committee's cases on their dashboard.
- Existing committees: "View members" now has **Add a member** and
  **Remove** (the Chairperson can't be removed; a committee can't drop
  below 3 members).
- API: `POST /api/committees/:id/members`, `DELETE /api/committees/:id/members/:name`.

## 5. Departments

- Expanded from 10 to 24 to match the University of Kotli's official list
  (uokajk.edu.pk): added Allied Health Sciences, Architecture and Town
  Planning, Artificial Intelligence, Banking and Finance, Biotechnology,
  Botany, Commerce, Data Science, Economics, International Relations,
  Psychology, Public Administration, Software Engineering, Urdu.
- Existing databases get the new departments merged in once on startup;
  departments the admin removes in Settings afterwards stay removed.

## 6. Reports not showing on the dashboard

- Named reports always appear under Dashboard / My reports. Anonymous
  reports never do: by design the case stores no link to the account, so
  nobody (including the system) can tell who filed it.
- The "File a report" review step showed a hard-coded "Ali Hassan
  (UOK-CS-22-014)" for every user. It now shows the signed-in person, and
  their registration number is saved with named reports (admin no longer
  sees "(null)").
- The success screen, review step and empty dashboards now state that
  anonymous reports are not listed in the account.

## Why seeded cases show no photos

The demo cases created by `npm run seed` (e.g. HRS-2026-0128) only contain
evidence *descriptions* such as "Written statement (2 pages)" — no files.
Photos appear for any report filed through "File a report" with images
attached.

## Files

New:
- `backend/src/services/evidence.service.js`
- `backend/src/services/llm.service.js`
- `backend/src/middleware/upload.middleware.js`
- `backend/src/services/documents.service.js`
- `backend/src/assets/university-logo.png` (PDF letterhead)
- `frontend/src/components/EvidenceGallery.jsx`
- `frontend/src/components/PdfViewerModal.jsx`

Modified (additions only, existing behaviour kept):
- backend: `config/env.js`, `models/Complaint.js` (optional file fields on
  evidence items), `controllers/complaint.controller.js`,
  `routes/complaint.routes.js`, `services/chat.service.js` (original
  `replyFor` kept as fallback), `controllers/chat.controller.js`,
  `routes/chat.routes.js`, `middleware/rateLimit.middleware.js`,
  `services/committee.service.js`, `controllers/committee.controller.js`,
  `routes/committee.routes.js`, `validators/committee.validator.js`,
  `services/settings.service.js`, `models/Settings.js`,
  `package.json`, `.env`, `.env.example`
- frontend: `services/apiClient.js`, `services/complaintService.js`,
  `services/chatService.js`, `components/ChatWidget.jsx`,
  `services/committeeService.js`, `data/mockData.js` (departments),
  `pages/UserFileReport.jsx`, `pages/AdminComplaintDetail.jsx`,
  `pages/AdminCommittees.jsx`, `pages/TeacherDashboard.jsx`,
  `pages/StudentDashboard.jsx`

---

# Changes — Mobile app (React Native)

New `mobile/` folder: a React Native (Expo SDK 57) app for Android and iOS
that runs the existing web frontend in a native WebView, adding native file
downloads (open / save / share), full-document PDF viewing, camera and file
uploads, Android back-button handling, external-link handling and an
offline screen. See `mobile/README.md`.

No page, component, service or backend file was changed. Additions only:

- `frontend/vite.config.js` — dev-server proxy `/api` → `http://localhost:5000`
  (used only by `dev:mobile`; `npm run dev` still calls the backend directly).
- `frontend/.env.mobile` — new: `VITE_API_BASE_URL=/api` for mobile mode.
- `frontend/package.json` — new script `dev:mobile` (`vite --host --mode mobile`).
- `package.json` (root) — new scripts `install:mobile`, `dev:mobile`, `mobile`.
- `README.md` — "Mobile app" section.

The mobile tooling needs Node.js 20.19.4 or newer.

---

# Changes — Witness links + committee messages to the complainant

Additions only. No existing line of code was changed or removed: every
existing file listed under "Modified" below only gained new lines (imports,
a route, a nav item, or one component placed on a page). Nothing to install
— no new dependencies, no new environment variables.

## 1. Witness links

Committee members can ask a witness for a written statement through a
private link. The witness doesn't need an HRS account.

- **Where:** Committee → My cases → open a case → *Investigation tools* →
  *Witness links*.
- **Create a link:** optionally note who it's for (only the committee sees
  this) and a short note the witness will see; pick 3, 7, 14 or 30 days.
  Then *Copy link*, *Send on WhatsApp*, *Send by email* or *Share…* (phones).
- **The witness** opens `/witness/<token>`, sees only the case reference,
  committee name and the note — never the complaint, the complainant or the
  respondent — and writes a statement (name, role, optional phone/email,
  statement, truth confirmation).
- **Rules:** each link works once and expires; the committee can *Withdraw*
  an unused link; links stop working when the case is resolved. Only a
  SHA-256 hash of the token is stored, so the full link is shown **once**,
  at creation (lost it → withdraw and create a new one).
- **Who sees statements:** the assigned committee and the admin (admin
  views are audit-logged). Not the complainant, not HODs.
- A neutral timeline entry is added ("A witness statement was received
  through a secure witness link.") and the committee member who created the
  link gets an email notice.
- Public endpoints have their own per-IP rate limits (60 opens / 15 min,
  10 statements / hour) on top of the global API limit, and send
  `Cache-Control: no-store` and `Referrer-Policy: no-referrer`.

## 2. Messages from the committee to the complainant

- **Committee:** same panel → *Message the complainant*. Types: request for
  information, hearing notice (date/time + place), investigation update,
  general. Optional "reply by" date. Shows whether the message was *Seen*,
  and flags *New reply*.
- **Complainant:** new **Messages** item in the sidebar with an unread
  count, a `/messages` inbox, and a *Messages from the committee* card on
  each report page. They can reply on the thread.
- **Email notice:** the complainant is emailed that they have a new message
  — the email never contains the message text, only the case reference and
  a sign-in link. (Without SMTP, these print to the backend console like
  the login codes do.)
- **Respects the existing privacy setting** "Allow the committee to contact
  me directly" (Settings → Privacy, whose help text says "Otherwise, all
  communication is routed through the admin"). When it's off, a committee
  message is held; the admin is emailed and sees *Forward to complainant*
  on the case page. Once forwarded it appears as sent by "HRS admin office,
  on behalf of <committee>", and the committee can't reply on that thread
  directly.
- **Anonymous reports can't be messaged** — by design they have no account
  attached. The panel says so; witness links still work for those cases.
- **Admin oversight:** the admin case page shows both tabs read-only
  (plus forwarding and replying).
- Every send, reply, forward, link creation/withdrawal and statement is
  written to the audit log.

## API

| Method | Path | Who |
|---|---|---|
| GET | `/api/investigation/cases/:caseId/witness-links` | Assigned committee, Admin |
| POST | `/api/investigation/cases/:caseId/witness-links` | Assigned committee |
| DELETE | `/api/investigation/cases/:caseId/witness-links/:linkId` | Assigned committee, Admin |
| GET | `/api/investigation/cases/:caseId/messages` | Assigned committee, Admin |
| POST | `/api/investigation/cases/:caseId/messages` | Assigned committee |
| POST | `/api/investigation/cases/:caseId/messages/:messageId/forward` | Admin |
| GET | `/api/messages/me` (`?caseId=` optional) | Complainant |
| GET | `/api/messages/me/unread-count` | Complainant |
| POST | `/api/messages/:messageId/read` | Complainant |
| POST | `/api/messages/:messageId/replies` | Complainant, assigned committee, Admin |
| GET | `/api/witness/:token` | Public (token) |
| POST | `/api/witness/:token` | Public (token) |

"Assigned committee" = a Committee-member account linked to the committee
the case is currently assigned to (the same rule the committee dashboard
already uses).

## Mobile app

No changes needed — it runs the same web pages. WhatsApp/email share
buttons open the phone's apps through the existing external-link handling.

## Files

New:
- backend: `models/WitnessLink.js`, `models/CaseMessage.js`,
  `services/caseAccess.service.js`, `services/witness.service.js`,
  `services/caseMessage.service.js`, `services/investigationNotify.service.js`,
  `controllers/investigation.controller.js`,
  `validators/investigation.validator.js`, `routes/investigation.routes.js`,
  `routes/messages.routes.js`, `routes/witness.routes.js`
- frontend: `services/investigationService.js`, `services/useMyMessages.js`,
  `components/CaseInvestigationTools.jsx`, `components/CaseMessagesPanel.jsx`,
  `components/UnreadMessagesBadge.jsx`, `pages/UserMessages.jsx`,
  `pages/WitnessStatement.jsx`

Modified (lines added only — 0 lines changed or removed):
- `backend/src/routes/index.js` (+5): mounts the three new routers.
- `frontend/src/App.jsx` (+10): `/messages` and `/witness/:token` routes.
- `frontend/src/components/UserLayout.jsx` (+11): "Messages" nav item,
  its icon, and the unread badge.
- `frontend/src/pages/CommitteeDashboard.jsx` (+6): the tools panel inside
  each opened case.
- `frontend/src/pages/UserReportDetail.jsx` (+3): the messages card.
- `frontend/src/pages/AdminComplaintDetail.jsx` (+3): the oversight panel.

---

# Changes — Registered committee members + assigning cases to them

Additions only, like the sections above. No original line was changed or
removed; no new dependencies or environment variables.

## 1. Only registered committee members are shown

- **New admin page: Admin → Committee members** (`/admin/committee-members`).
  It lists only people who **created an HRS account as a Committee member**
  (Register → Committee member). Faculty, students, HODs and names typed in
  when forming a committee without an account are never listed — even if
  that person sits on a committee.
- Each member shows their designation, department, email, which committees
  they sit on (and their role there), how many open cases they're assigned,
  and whether the account is suspended.
- **Assign a case** right from a member's card (open cases that already
  have a committee; that member's own committees' cases are listed first).

## 2. Assigning a case to committee members

- **Admin case page → "Assign to committee members"** (below "Manage this
  case"). Pick one or more registered committee members; the case's own
  committee members are listed first and tagged "On <committee>". Optional
  note to the members. Remove a member at any time.
- **Rules (enforced by the API, not just the screen):**
  - Only accounts with the Committee member role can be assigned; suspended
    accounts can't.
  - The case must already have a committee (set it in "Manage this case").
  - Resolved cases can't get new members. Up to 10 members per case.
  - The respondent can never be assigned to investigate their own case.
- Assignment adds a timeline entry ("Assigned to … (Inquiry Committee A) for
  investigation."), is audit-logged, and emails each member (no case
  details in the email). Removals are kept in history, not deleted.
- **Committee console → "Assigned to me"** (`/committee/assigned`), with an
  open-case count in the sidebar. Each case shows the admin's note, who
  else is assigned, the complaint, evidence and timeline, a "Report to
  admin" outcome form, and the investigation tools (message the
  complainant, witness links). The existing "My cases" page is unchanged.
- Assigned members can use the investigation tools on that case even if
  they don't sit on its committee; removing them takes that access away.

## Also fixed (in last update's code, not original code)

- The committee's "New reply" flag could disappear in development because
  loading the messages panel also marked replies as read. Loading no longer
  changes anything; the panel marks replies read with a separate call
  (`POST /api/investigation/cases/:caseId/messages/read`).

## API

| Method | Path | Who |
|---|---|---|
| GET | `/api/assignments/committee-members` | Admin |
| GET | `/api/assignments/cases/:caseId` | Admin |
| POST | `/api/assignments/cases/:caseId` (`{ memberIds: [], note? }`) | Admin |
| DELETE | `/api/assignments/cases/:caseId/:memberId` | Admin |
| GET | `/api/assignments/me` | Committee member |
| GET | `/api/assignments/me/count` | Committee member |

## Not changed

"Form a new committee" on the Committees page still lets the admin type
any name (and still suggests Faculty accounts), because changing that form
means editing existing code. People added that way just can't be assigned
cases unless they have a Committee-member account.

## Files

New:
- backend: `models/CaseAssignment.js`, `services/caseAssignment.service.js`,
  `controllers/assignment.controller.js`, `routes/assignment.routes.js`
- frontend: `services/assignmentService.js`,
  `components/CaseMemberAssignment.jsx`, `components/AssignedCasesBadge.jsx`,
  `pages/AdminCommitteeMembers.jsx`, `pages/CommitteeAssignedCases.jsx`

Modified (lines added only):
- `backend/src/routes/index.js` (+3): mounts `/api/assignments`.
- `frontend/src/App.jsx` (+8): the two new routes.
- `frontend/src/components/AdminLayout.jsx` (+9): "Committee members" nav
  item and icon.
- `frontend/src/components/CommitteeLayout.jsx` (+11): "Assigned to me" nav
  item, icon and count.
- `frontend/src/pages/AdminComplaintDetail.jsx` (+3): the assignment panel.
- From the previous update: `services/caseAccess.service.js` (+3, assigned
  members get tool access), and the read-flag fix described above.

---

# Changes — Supervisor's requests: full name, department view, AI solution + 3-member review, Gemini chatbot

No new npm packages (Gemini is called with Node's built-in `fetch`, PDFs
use the existing `pdfkit`). Existing features work exactly as before; the
API tests and the original flows (OTP login, filing, "Report to admin",
witness links, messages, PDFs, HOD view) were re-run after the changes.

## Setup after pulling these changes

1. In `backend/.env`, paste a Google Gemini API key (free at
   https://aistudio.google.com/apikey):

   ```
   GEMINI_API_KEY=your-key-here
   ```

   Leave it blank and everything still works: the chatbot uses its built-in
   answers and case solutions come from the built-in HEC policy rules.
   `ANTHROPIC_API_KEY` is no longer used.
2. To get the demo committee accounts used by the review (below), seed again:
   `npm run seed --prefix backend` adds/updates the demo accounts, committees
   and the 5 demo cases and keeps everything else; `npm run seed` (from the
   root) deletes **all** data first and starts fresh.
3. `npm run dev` as usual.

## 1. Front page shows "Harassment Reporting System"

- The public header (front page, and the same header on Log in / Register)
  now reads **Harassment Reporting System** instead of "HRS UOK". The hero
  text, "Who … is for" heading, chatbot section, footer and browser-tab title
  use the full name too. Case references (HRS-2026-0128) are unchanged.
- The chatbot window is titled "Harassment Reporting System Assistant".
- Inside the consoles (admin/committee/user sidebars) the short "HRS UOK"
  logo is unchanged, because those pages weren't part of the request.

## 2. Department-wise cases for the admin

- New sidebar item **Admin → Department cases** (`/admin/departments`).
- Totals at the top (departments with cases, total, open, overdue), every
  department with its case count, open/overdue counts and a status bar;
  departments with no cases are folded away at the bottom. Search by name.
- Choose a department to see its cases (case ID, priority, category,
  respondent's role, date, committee, status) and filter by status chips;
  "View case" opens the normal case page. The choice is kept in the URL
  (`?dept=Computer Science`), so Back and shared links work.
- The admin **Dashboard** has a new "Cases by department" card (busiest
  departments, bars split by status) linking to the full view.
- API: `GET /api/department-cases` (Admin). A department's cases come from
  the existing `GET /api/complaints?department=…`.

## 3. AI-suggested solution, sent to 3 committee members who agree or disagree

**The AI agent.** Every case gets a suggested solution: a neutral summary,
severity, the policy points that apply, investigation steps, interim
protective measures, a **proposed resolution** and a **recommended finding**
(upheld / no violation / escalate to the Senior Review Panel).
- Made automatically when a complaint is filed, and on demand from the case
  page ("Generate a suggested solution" / "Ask the AI agent for a new
  suggestion", with optional instructions).
- Gemini is used when a key is set (`GEMINI_SOLUTION_MODEL`, default
  `gemini-3.8-flash`). If that fails (e.g. free-tier quota), the chat model
  is tried, then the built-in HEC policy rules — so a suggestion always
  appears. The source is shown on screen and in the PDF.
- Privacy: only the category, department, respondent's **role**, dates,
  evidence labels, timeline notes and the description (with e-mail
  addresses, phone numbers and registration numbers masked) are sent.
  The complainant's identity and the respondent's name are never sent.

**Sent to 3 members of one committee.** When the admin assigns a case to a
committee (Manage this case → Save changes), it goes automatically to 3
members of that committee who have portal accounts — the Chairperson first,
then the roster order. Each member is emailed (the email has no case details).
- If the committee has fewer than 3 members with accounts, the case page
  says so and the admin chooses the panel there, filling empty seats with
  other registered committee members. If the committee *does* have 3,
  all reviewers must come from it.
- The admin can **Change the panel** at any time (starts again at round 1).
  Moving the case to another committee cancels the old review and starts
  one with the new committee; setting it back to "Unassigned" cancels it.

**Each member gets the PDF and agrees or disagrees.**
- New committee sidebar item **Case reviews** (`/committee/reviews`) with a
  count of reviews waiting for you.
- Each member's **personal PDF copy** ("Prepared for … seat 1 of 3") has the
  case, the AI analysis, the proposed resolution and finding, the panel's
  responses, and — from round 2 — the objections that led to the revision.
  The admin sees when each member opened their copy.
- **Agree** (optional comment) or **Disagree** (a reason of at least 10
  characters is required). A member can change their response while the
  round is open. Everyone on the panel sees each other's responses and reasons.

**Revision rounds and the final decision.**
- If anyone disagrees, the admin or the panel's Chairperson (panel lead)
  revises the proposal: **"Ask the AI agent to revise it"** (it rewrites the
  proposal using every member's reasons and says what changed) or **"Edit
  it myself"**. The new version goes to all 3 members as the next round.
- When **all 3 members agree on the same proposal**, the final decision is
  recorded on the case automatically: outcome text and outcome code, status
  Resolved (or stays Under investigation for "escalate"), a timeline entry,
  and the existing **Decision letter** becomes available. The admin and the
  members are emailed.
- Earlier rounds, votes and cancelled reviews are kept (audit trail); every
  step is in the audit log.

**API** (`/api/reviews`)

| Method | Path | Who |
|---|---|---|
| GET | `/cases/:caseId` | Admin, panel members |
| GET | `/cases/:caseId/pdf` (`?round=`) | Admin, panel members |
| POST | `/cases/:caseId/start` (`{ memberIds?: [3 ids] }`) | Admin |
| POST | `/cases/:caseId/solution` (`{ instructions? }`) | Admin |
| POST | `/cases/:caseId/vote` (`{ decision: "agree"\|"disagree", reason }`) | Panel members |
| POST | `/cases/:caseId/revise` (`{ mode: "ai"\|"manual", instructions?, content? }`) | Admin, panel Chairperson |
| GET | `/me`, `/me/count` | Committee member |

**Demo accounts added by the seed** (password `Password123!`), so Inquiry
Committees A and B each have 3 members who can log in:
`sana.tariq@committee.uok.edu.pk` (Committee A),
`hina.malik@committee.uok.edu.pk` and `adeel.abbasi@committee.uok.edu.pk`
(Committee B). The Senior Review Panel still has 2 accounts, which shows
the "choose the panel" path. Try it: log in as admin, open HRS-2026-0128,
assign it to Inquiry Committee A, then log in as Dr. Ayesha Raza, Mr. Bilal
Ahmed and Ms. Sana Tariq to respond under Case reviews.

## 4. Chatbot uses Gemini and answers in detail

- The chatbot now calls the **Google Gemini API** instead of the Claude API
  (`backend/src/services/llm.service.js`; default model
  `gemini-3.5-flash-lite`, which has the most generous free tier).
- New instructions: answer **every** question accurately and in detail —
  direct answer first, then steps, time limits, who is involved and what to
  do next; answer each part of multi-part questions; answer general
  (non-HRS) questions fully as well, and say so when unsure instead of
  guessing. It also knows the new review process and department view.
- Longer answers allowed (`CHAT_MAX_TOKENS` 700 → 4096) and a larger chat window.
- Without a key (or if Gemini is unavailable) the chatbot now gives
  **detailed built-in answers** on ~20 topics (filing, anonymity, evidence,
  what happens next, who decides, time limits, appeals, status of your own
  cases, account/OTP, counselling, retaliation, witnesses, messages,
  policy…), including common Roman Urdu words. Crisis messages still get
  the counselling response instantly, without any API call.
- Gemini's safety filters are set to block only high-risk content, so
  questions *about* harassment aren't refused.
- If a model rejects a setting, the request is retried in a simpler form;
  quota/outage errors fall back to the built-in answers.

New settings (all optional, see `backend/.env.example`): `GEMINI_API_KEY`,
`GEMINI_MODEL`, `GEMINI_THINKING_LEVEL`, `GEMINI_SOLUTION_MODEL`,
`GEMINI_SOLUTION_THINKING_LEVEL`, `AI_SOLUTION_TIMEOUT_MS`,
`AI_SOLUTION_AUTO`, `REVIEW_PANEL_SIZE`.

> Free-tier Gemini keys allow Google to use requests to improve its
> products. For real complaints, use a paid (billing-enabled) key.

## Not changed

- A committee member can still record an outcome alone with the existing
  "Report to admin" form (My cases / Assigned to me); the 3-member review
  runs alongside it.

## Files

New:
- backend: `models/CaseSolution.js`, `models/CommitteeReview.js`,
  `services/caseSolution.service.js`, `services/committeeReview.service.js`,
  `services/solutionPdf.service.js`, `services/departmentCases.service.js`,
  `routes/review.routes.js`, `routes/departmentCases.routes.js`
- frontend: `pages/AdminDepartmentCases.jsx`, `pages/CommitteeReviews.jsx`,
  `components/CaseReviewPanel.jsx`, `components/DepartmentCasesCard.jsx`,
  `components/PendingReviewsBadge.jsx`, `services/reviewService.js`,
  `services/departmentCasesService.js`

Modified:
- `backend/src/services/llm.service.js` — rewritten for Gemini (same `complete()` interface, plus `completeJson()`).
- `backend/src/services/chat.service.js` — prompt now asks for detailed, accurate answers and describes the new review process; detailed built-in answers added; the reply cleaner keeps the blank line before a list.
- `backend/src/config/env.js` — Gemini and review settings (replace the Anthropic ones).
- `backend/src/services/complaint.service.js` (+15) — prepares the AI suggestion when a case is filed; starts the review when the committee changes.
- `backend/src/services/documents.service.js` — exports its PDF helpers for the new PDF (no change to the existing PDFs).
- `backend/src/routes/index.js` (+6) — mounts `/api/department-cases` and `/api/reviews`.
- `backend/src/seed/seed.js` — 3 demo committee accounts, linked to Committees A and B; `--fresh` also clears the new collections.
- `backend/.env`, `backend/.env.example` — Gemini settings instead of Anthropic.
- frontend: `pages/Landing.jsx`, `components/Navbar.jsx`, `components/Logo.jsx` (optional `title` prop; default unchanged), `index.html` — full name; `components/ChatWidget.jsx` — name, size; `App.jsx` (+12), `components/AdminLayout.jsx` (+9), `components/CommitteeLayout.jsx` (+13), `pages/AdminComplaintDetail.jsx` (+8), `pages/AdminDashboard.jsx` (+4) — new routes, nav items and panels.

---

# Changes — Automatic forwarding to the Vice Chancellor & Registrar + their dashboards

Additions only. Existing files gained a few lines each (listed below);
nothing was rewritten. No new dependencies, no new environment variables.

## Setup

- **Accounts:** `npm run seed` now also creates two demo accounts
  (password `Password123!`): `vc@uok.edu.pk` (role *Vice Chancellor*) and
  `registrar@uok.edu.pk` (role *Registrar*). On a real database, the admin
  invites them instead: Users → Invite → role "Vice Chancellor" / "Registrar".
  These roles can't self-register.
- **Existing cases:** on the next backend start, every open case that meets
  the rules is forwarded once (quietly, no emails).
- **Development mode creates them for you:** when the backend starts with
  NODE_ENV=development and there is no Vice Chancellor / Registrar account,
  it creates `vc@uok.edu.pk` and `registrar@uok.edu.pk` with `Password123!`
  (logged as "[DEV] Created …"). Never in production, never overwrites an
  existing account; switch off with `DEV_SENIOR_ACCOUNTS=false`.
- **Quickest way to get the two accounts on any database** (touches nothing
  else): `npm run create-senior --prefix backend` creates — or resets the
  password of — `vc@uok.edu.pk` and `registrar@uok.edu.pk` with
  `Password123!`. Add `-- --password "YourPass123!"` for your own password.

## 1. Automatic forwarding

Every complaint is scored for **sensitivity** when it's filed, and again
whenever its priority, status, appeal or outcome changes.

| Signal | Points |
|---|---|
| Category: Physical conduct | +3 |
| Category: Retaliation / Academic coercion | +2 |
| Category: Discrimination / Verbal / Online harassment | +1 |
| Respondent is an HOD | +2 |
| Respondent is faculty / lecturer | +1 |
| Description mentions sexual misconduct, threats/violence, blackmail, or self-harm | +3 (first), +1 per extra signal |
| Description mentions stalking or a minor | +2 |
| Description suggests repeated conduct / several victims | +1 |
| Priority High / Low | +2 / −1 |

**Critical** = 6 or more, **Sensitive** = 3–5, **Standard** = below 3.
Red flags set a floor: any serious signal makes the case at least
Sensitive; self-harm, or two serious signals together, makes it Critical.
Keywords cover English and common Roman Urdu.

**Who gets the case:**

- **Vice Chancellor**: Critical cases, any complaint against an HOD, appeals,
  escalations to the Senior Review Panel, and Sensitive/Critical cases that
  pass the HEC deadline.
- **Registrar**: Sensitive or Critical cases, any High-priority case, any
  overdue case, appeals, escalations, and complaints against an HOD.

Forwarding never reverses. When a case gets more serious (priority raised,
overdue, appealed, escalated), it goes back into the office's
"Needs your attention" list and the office gets another email. The admin
can also forward any case by hand from the case page.

The case timeline gets a neutral line ("Case forwarded to the Office of the
Vice Chancellor for oversight."). The reasons, the score and the offices'
remarks are stored separately (`SeniorReferral` collection), so they never
reach the complainant, the respondent or an HOD. Emails to the offices
include only the case reference, sensitivity level and a sign-in link.

## 2. Vice Chancellor dashboard (`/vc`)

- Tiles: awaiting your review, critical cases open, appeals in review,
  overdue cases with your office, open cases against senior staff,
  % of decisions made within the HEC deadline.
- Needs your attention: unreviewed forwarded cases, most serious first,
  each showing why it was sent.
- Appeals with your office, and the cases you're already monitoring.
- University at a glance (open, overdue, awaiting triage, average days to
  decide), open cases by sensitivity, department hotspots, open cases by
  category, filed vs resolved over the last 6 months (with a table view).

## 3. Registrar dashboard (`/registrar`)

- Tiles: awaiting your review, forwarded & open, overdue (whole
  university), due in 7 days, waiting for a committee (and how long the
  oldest has waited), appeals in review.
- Needs your attention (same as the VC's).
- **Deadline watch**: every open case overdue or due within 7 days.
- **Waiting for a committee**: unassigned cases, longest-waiting first.
- Committee workload (open / overdue / average age per committee), HEC
  deadline compliance, open cases by department / sensitivity / category,
  and the 6-month trend.
- Cases that weren't forwarded show only their reference, department and
  committee. No description, no names.

## 4. Forwarded cases (`/vc/cases`, `/registrar/cases`)

- List with tabs (Needs review / Open / Closed / All), a sensitivity filter
  and search.
- Case page: why it was forwarded, what made it sensitive, forwarding
  history, whether the other office has reviewed it, the full complaint
  (same confidentiality rules as before: anonymous reporters are never
  named, the respondent's name stays withheld until the inquiry starts),
  evidence labels (files stay with the admin and committee), and the
  timeline.
- **Mark as reviewed**, and **Remarks & directives** to the HRS admin. Only
  the admin and the other senior office can see remarks. The admin gets an
  email that doesn't include the remark text.
- Every view, review and remark is audit-logged.

## 5. Admin case page

New **Vice Chancellor & Registrar** panel: the case's sensitivity and
reasons, which offices have it and whether they've reviewed it, their
remarks, and a **Forward by hand** control. It warns you if no
VC/Registrar account exists yet.

## API

| Method | Path | Who |
|---|---|---|
| GET | `/api/senior/dashboard` | Vice Chancellor, Registrar |
| GET | `/api/senior/cases` | Vice Chancellor, Registrar |
| GET | `/api/senior/cases/:caseId` | The office it was forwarded to |
| POST | `/api/senior/cases/:caseId/acknowledge` | The office it was forwarded to |
| POST | `/api/senior/cases/:caseId/remarks` | The office it was forwarded to |
| GET | `/api/senior/rules` | Vice Chancellor, Registrar, Admin |
| GET | `/api/senior/admin/cases/:caseId` | Admin |
| POST | `/api/senior/admin/cases/:caseId/forward` | Admin |

## Files

New:
- backend: `models/SeniorReferral.js`, `services/seniorRouting.service.js`,
  `services/seniorOffice.service.js`, `controllers/senior.controller.js`,
  `routes/senior.routes.js`
- frontend: `components/SeniorLayout.jsx`, `components/SeniorWidgets.jsx`,
  `components/SeniorReferralPanel.jsx`, `pages/VcDashboard.jsx`,
  `pages/RegistrarDashboard.jsx`, `pages/SeniorCases.jsx`,
  `pages/SeniorCaseDetail.jsx`, `services/seniorService.js`

Modified (lines added only):
- `backend/src/config/constants.js` (+5): roles `Vice Chancellor`, `Registrar`.
- `backend/src/services/complaint.service.js` (+11): routing hook after filing, update, appeal and the overdue sweep.
- `backend/src/server.js` (+3): one-time forwarding of existing open cases at startup.
- `backend/src/routes/index.js` (+2): mounts `/api/senior`.
- `backend/src/seed/seed.js` (+8): VC and Registrar demo accounts; forwards seeded cases; `--fresh` clears referrals.
- `frontend/src/App.jsx` (+13): `/vc*` and `/registrar*` routes.
- `frontend/src/services/authService.js` (+2): where the new roles land after login.
- `frontend/src/pages/AdminComplaintDetail.jsx` (+2): the new panel.
- `frontend/src/pages/AdminUsers.jsx` (+3, 1 line extended): the two roles in the invite form and role badges.

---

# Changes — AI decides after examining the evidence, under HEC & AJK/Pakistan rules; AI checks each "disagree" reason

Builds on the existing AI-suggested solution and 3-member review. No new
npm packages. Two new optional settings (both on by default) in
`backend/.env`:

```
AI_READ_EVIDENCE=true      # send the evidence files themselves to Gemini (false = labels only, as before)
AI_CHECK_OBJECTIONS=true   # AI checks each "disagree" reason; valid ones are added automatically
```

## 1. The AI examines every piece of evidence

- **What it gets:**
  - Photos/screenshots, PDFs, audio and video are sent to Gemini as the files themselves.
  - Word (.docx) and text files are sent as their text.
  - Witness statements are sent without the witness's name or contact details.
  - The complainant's replies to the committee's questions are included.
  - E-mail addresses, phone numbers and registration numbers are masked in all text.
- **Large files:** small files go inline in the request. Large ones (e.g. a 20 MB video) are uploaded through the Gemini Files API and deleted straight after.
- **Unreadable files:** old `.doc` and GIF files can't be read. The decision says so, e.g. "E5 old-letter.doc — ask for a PDF or .docx".
- **The decision now includes:**
  - **Evidence examined:** one entry per item (E1…, W1…, M1…) saying what it shows, whom it supports, and its weight (strong/moderate/weak/none).
  - **Penalty under the rules:** respondent type (student / employee / third party), level (none / minor / major), and measures chosen only from the list the rules allow, with the legal basis.
  - **Legal basis:** each line cites the instrument and section and how it applies.
- **First round uses the full file:** when a case goes to the panel, the proposal is regenerated if evidence, a witness statement or a reply arrived after it was made. Round 1 therefore always reflects the full file. If new material arrives during a review, the case page says so.
- **Privacy:** with AI_READ_EVIDENCE=true, evidence files are processed by Google Gemini. Use a paid (billing-enabled) key for real complaints, and set AI_READ_EVIDENCE=false to keep files on your server.

## 2. Decisions follow the HEC policy and AJK / Pakistan law

The rules are in `backend/src/utils/harassmentLaw.js`:

- **HEC Policy on Protection Against Harassment in HEIs (Revised 2025):**
  - notified 15 Oct 2025, binding on all HEIs;
  - covers definitions, jurisdiction, interim measures, committee composition, timelines (3 / 7 / 30 / 7 days), "totality of the circumstances", penalties, appeal within 30 days, mala fide allegations, reprisal, and faculty–student relationships.
- **AJK Protection against Harassment of Women at the Workplace Act, 2014 (Act XX of 2014):**
  - the minor and major penalty lists for employees;
  - appeal to the District & Sessions Judge within 30 days, then the High Court within 60 days.
- **Protection against Harassment of Women at the Workplace Act, 2010** (as amended in 2022).
- **Criminal law:**
  - PPC s.509 and PECA 2016 ss.21 and 24;
  - the AI flags possible offences and advises telling the complainant of the right to report.
- **No AI key:** the built-in rules now cite these sections and list the penalties the rules allow, so the committee chooses.
- **Appeal window:** HEC and the AJK Act both allow **30 days** to appeal, but this system's Settings use 14. Each decision now flags this. Update it under Admin → Settings → SLA.

## 3. Committee members' designations

- Each panel member's designation and department are taken from their profile.
  - Shown on the review panel, in the PDF, and in the final decision.
  - Also in the timeline entry ("Dr. Ayesha Raza, Associate Professor…").
- **Composition check (HEC §7.2; AJK Act s.3):**
  - three members;
  - a Chairperson;
  - one from senior management, read from the designation (Registrar, Dean, Director, HOD…);
  - at least one woman — gender isn't stored, so the admin is asked to confirm.
- **How the AI uses it:** the AI is told the panel and mentions any unmet point. A member's seniority never changes the finding.
- Add designations under each member's **Profile** if they're missing.

## 4. Disagreeing → the AI checks the reason → valid points are added

**Checking:** a member who disagrees must still give a reason. The AI agent checks it against the evidence and the rules:

- **Valid:** evidence missed or misread, a rule misapplied, a penalty not allowed or out of proportion, a timeline or procedure problem, or a missing protection or referral.
- **Partly valid:** some points accepted.
- **Not valid:** no real reason; contradicts the evidence; prejudice or irrelevant factors (character, dress, standing, delay in reporting, the university's image); or asks for something the rules don't allow.

**What happens next:**

- When every reason in the round has been checked and at least one is valid, the AI agent revises the proposal automatically. Only the accepted points are added, and the revision says how each was added ("Members' points added to this version"). All 3 members then vote again.
- A rejected reason gets a short, respectful explanation citing the evidence and sections. The member can agree, or give a better reason, which is checked again.
- **People keep the final say:** the admin or the panel's Chairperson can **Accept this reason anyway**, and it is then added in the same way.
- Every verdict is saved with the vote: shown on the panel, in the earlier rounds and in the PDF, and recorded in the audit log.
- The member is emailed that their reason was checked (no content in the email).
- **Without a Gemini key, built-in checks are used:** empty or prejudiced reasons, and requests to reveal an anonymous complainant, are rejected; specific reasons are accepted.
- **Fixed:** in the offline reviser, "should be upheld, **not** escalated" was read as "escalate".

## 5. Chatbot and admin explainer

- The chatbot now explains the forwarding to the VC/Registrar and the evidence-based review, with or without Gemini.
- The admin case page's "Vice Chancellor & Registrar" panel has a **How forwarding works** explainer.

## API

| Method | Path | Who |
|---|---|---|
| POST | `/api/reviews/cases/:caseId/objections/:memberId/accept` (`{ note? }`) | Admin, panel Chairperson |

Existing review responses gain `aiCheck` on each vote, designations and
`compositionChecks` on the panel, `newEvidenceSinceProposal`, and the new
decision fields (`evidenceAssessment`, `evidenceReviewed`, `penalty`,
`objectionResponses`, `panel`).

## Files

New:
- backend: `utils/harassmentLaw.js`, `utils/docxText.js`, `services/aiEvidence.service.js`, `services/objectionCheck.service.js`
- frontend: `components/AiDecisionDetails.jsx`

Modified:
- backend: `services/caseSolution.service.js`, `services/committeeReview.service.js`, `services/llm.service.js` (new `completeJsonParts`), `services/solutionPdf.service.js`, `services/chat.service.js`, `services/seniorOffice.service.js`, `models/CaseSolution.js`, `models/CommitteeReview.js`, `routes/review.routes.js`, `config/env.js`, `.env.example`
- frontend: `components/CaseReviewPanel.jsx`, `components/SeniorReferralPanel.jsx`, `services/reviewService.js`
- Most edits are added lines. A few existing lines were swapped in place: the decision step now calls the evidence-reading version, the AI revision now passes only accepted reasons, and some on-screen wording was updated.

---

# Changes — No one-time code at login (only when creating an account)

- **Login:** email (or registration number) + password, then **Sign in**. You go straight to your dashboard; no code is emailed.
- **Create an account:** unchanged. The 6-digit code is still emailed to confirm the address.
- **Turning the login code back on:** set `LOGIN_OTP=true` in `backend/.env`, then restart. The second step at login comes back.
- The chatbot's sign-in answers now say the same thing.

Files: `backend/src/services/auth.service.js`, `backend/src/controllers/auth.controller.js`, `backend/src/config/env.js`, `backend/.env.example`, `backend/src/services/chat.service.js`, `frontend/src/pages/Login.jsx`, `frontend/src/services/authService.js`.

---

# Changes — Every decision shows how many members made it, with their designations

When a decision is recorded, the case now stores who made it (`decidedBy`):

- the number of committee members
- how it was decided:
  - **unanimous**: all 3 review members agreed
  - **recorded by one member**: one member's "Report to admin"
- the committee
- each member's **name, designation and committee role**

Designations come from each person's profile; committee roles come from the committee roster.

It appears:

- **On the case page:**
  - Admin: under "Recorded outcome", and in the final-decision box of the review panel.
  - Complainant: "Committee decision" on the report page.
  - Committee: Case history.
  - VC/Registrar: the case page.
  - Example: "Decided by 3 committee members · unanimous · Inquiry Committee A — Dr. Ayesha Raza — Associate Professor · Chairperson …"
- **In the timeline:** "Final decision recorded (round 2). Outcome: Complaint upheld. Decided unanimously by 3 committee members of Inquiry Committee A: Dr. Ayesha Raza — Associate Professor, Chairperson; …"
- **In the decision letter (PDF):**
  - A "Decision made by 3 committee members (unanimous)" section with each member and designation.
  - A signature line for every deciding member (name, designation, committee role), plus the HRS Administrator.

A member without a designation shows "designation not recorded". Add it under that member's Profile. If a case's outcome is set back to "in progress", the record is cleared.

Files: new `backend/src/services/decisionRecord.service.js` and `frontend/src/components/DecidedBy.jsx`. Edits in:
- `models/Complaint.js` (new `decidedBy` field)
- `services/committeeReview.service.js`
- `controllers/committee.controller.js`
- `services/documents.service.js`
- `services/seniorOffice.service.js`
- `frontend/src/pages/AdminComplaintDetail.jsx`, `UserReportDetail.jsx`, `CommitteeHistory.jsx`, `SeniorCaseDetail.jsx`
- `components/AiDecisionDetails.jsx`

---

# Changes — See who is on each inquiry committee (admin and members)

**Admin — when assigning a case** (case page → Manage this case → Assign to committee):

- Each option shows the size and the Chair, e.g. "Inquiry Committee A — 3 members · Chair: Dr. Ayesha Raza".
- When a committee is chosen, its members are listed under the box. For each member:
  - committee role (Chair marked), designation, department and e-mail;
  - whether they have a portal account (only those can review cases).
- **Conflict-of-interest warnings** (HEC §7.2(c), (f)):
  - a member in the same department as the case;
  - a member who is the respondent.
- A note says what saving will do: the case goes to 3 members with portal accounts (Chair first), or the admin picks the panel if fewer than 3 have accounts.
- The committee-composition check (3 members, Chair, senior management, at least one woman) is shown too.

**Committee members — new "My committees" page** (Committee console → My committees, `/committee/committees`):

- Every committee you sit on, with all fellow members, their designations, roles, departments and e-mails.
- "(you)" marks your own entry.
- Shows each committee's open and resolved case counts and its composition check.

API (new):

| Method | Path | Who |
|---|---|---|
| GET | `/api/committees/roster` (`?caseId=` adds conflict flags) | Admin, Vice Chancellor, Registrar |
| GET | `/api/committees/mine` | Committee member |

Files: new `backend/src/services/committeeRoster.service.js`, `frontend/src/components/CommitteeRoster.jsx`, `frontend/src/pages/CommitteeMyCommittees.jsx`. Lines added in `backend/src/routes/committee.routes.js`, `frontend/src/pages/AdminComplaintDetail.jsx`, `frontend/src/components/CommitteeLayout.jsx`, `frontend/src/services/committeeService.js`, `frontend/src/App.jsx`.

---

# Changes — Committee lists show only people who have signed in

Committee member names are shown only for people who have **registered or signed in at least once**. Two kinds of entry are left out:

- demo accounts from the seed script that nobody has used;
- names typed into a committee without a portal account.

Each list says how many people it left out. A person appears automatically after their first sign-in, with nothing for the admin to do.

**How "signed in" is known:** the system already records every registration (`user.registered`) and login (`user.login`) in the audit log. The seed script never writes these, so demo accounts stay hidden until someone actually uses them.

Where it applies:

| Place | What changed |
|---|---|
| Case page → Manage this case → Assign to committee | Options read "Inquiry Committee A — 2 signed-in members · Chair: …" ("Chair: not signed in yet" if the Chair hasn't). The member list under it shows signed-in members only, each with their last sign-in date, plus a note such as "1 member isn't shown". |
| Committee console → My committees | Fellow members are signed-in people only. |
| Admin → Committee members | Signed-in accounts only, with last sign-in date; a note gives how many accounts are hidden. |
| Case page → Assign members (individual assignment) | Only signed-in members are offered. The server also refuses to assign someone who has never signed in. |
| Case review panel (3-member AI review) | Only signed-in members are offered and auto-picked. If a committee has fewer than 3, the admin fills the seats from other signed-in members. |
| Admin → Committees | Members who haven't signed in are hidden. A link ("N members haven't registered or signed in yet — show to manage") reveals them, marked in orange, so the admin can still remove them. Name suggestions in "Add a member" list signed-in people only. |

Past records are not changed: decisions, votes, timelines and existing assignments still show the names they were made with.

**Setting** (`backend/.env`): `MEMBERS_SIGNED_IN_ONLY=true` (default). Set `false` to list everyone again, including demo accounts nobody has used.

Files:

- New: `backend/src/services/signIns.service.js`.
- Backend, lines added in:
  - `backend/src/services/committeeRoster.service.js`
  - `backend/src/services/caseAssignment.service.js`
  - `backend/src/services/committeeReview.service.js`
  - `backend/src/services/committee.service.js`
  - `backend/src/controllers/assignment.controller.js` (`?summary=1`)
  - `backend/src/models/AuditLog.js` (index)
  - `backend/src/config/env.js`, `backend/.env.example`
- Frontend, lines added in:
  - `frontend/src/components/CommitteeRoster.jsx`
  - `frontend/src/pages/AdminComplaintDetail.jsx`
  - `frontend/src/pages/AdminCommitteeMembers.jsx`
  - `frontend/src/pages/AdminCommittees.jsx`
  - `frontend/src/components/CaseMemberAssignment.jsx`
  - `frontend/src/components/CaseReviewPanel.jsx`
  - `frontend/src/services/assignmentService.js`

---

# Changes — Delete committees, form committees from signed-in members, real profile numbers

**1. Admin can delete a committee** (Admin → Committees → open a committee → **Delete committee**)

- Clicking the button asks for confirmation on the page ("Yes, delete" / "Cancel").
- Deletion is refused while the committee still has cases that aren't resolved. The message lists them, e.g. "Inquiry Committee A still has 2 cases that aren't resolved (HRS-2026-0126, HRS-2026-0131). Assign them to another committee first", so no open case is left without a committee.
- Resolved cases keep the committee's name in their records.
- The audit log keeps the deleted committee's name, scope, Chair and members (`committee.deleted`).
- API: `DELETE /api/committees/:id` (Admin).

**2. Forming a committee: choose only signed-in committee members**

- **Form a new committee:** each row is a drop-down of people who registered as **Committee member** and have signed in. The Chairperson is chosen the same way, and a person already chosen in another row can't be picked again. Each person's designation and department are filled in from their account.
- **Add a member** (existing committee) is the same drop-down. It leaves out people already on that committee.
- Typed-in names are no longer accepted. The server refuses names without an account, accounts that have never signed in, suspended accounts, other roles and duplicates.
- If fewer than 3 committee members have signed in, the form says so.
- API: `GET /api/committees/member-accounts` (Admin). `POST /api/committees` and `POST /api/committees/:id/members` take `{ user: <account id>, role }` per member.
- With `MEMBERS_SIGNED_IN_ONLY=false`, accounts that have never signed in are listed too, and typed-in names are accepted again.

**3. Committee member Profile shows real numbers** (Committee console → Profile)

- The placeholder figures "5 Assigned · 11 Resolved · 22 Avg. days" and the fixed line "Inquiry Committee A · Chairperson" are removed.
- The page now counts only cases assigned to that person: by the admin ("Assigned to me") or by sitting on the case's 3-member review panel.
  - It shows **Assigned**, **Open**, **Resolved** and **Avg. days** (filing to decision for their resolved cases; "—" if none).
  - A line underneath explains where the count comes from.
- The committees line lists the committees the person really sits on, with their role, or "Not on a committee yet".
- An empty designation no longer leaves a stray "·".
- API: `GET /api/committees/me/summary` (Committee member).

Files:

- Backend, lines added in:
  - `backend/src/services/committee.service.js` (`getMemberAccounts`, `fromSignedInAccounts`, `deleteCommittee`)
  - `backend/src/services/caseAssignment.service.js` (`myCaseSummary`)
  - `backend/src/routes/committee.routes.js`
  - `backend/src/validators/committee.validator.js`
- Frontend, lines added in:
  - `frontend/src/pages/AdminCommittees.jsx`
  - `frontend/src/pages/CommitteeProfile.jsx`
  - `frontend/src/services/committeeService.js`

---

# Changes — Cases go to committees only; Delete button on every committee

**Cases are assigned to committees, not to individual people**

- **Admin → Committee members:** the per-person "Assign a case" button and form are removed. The page lists signed-in committee members with:
  - their committees;
  - the number of open cases on those committees;
  - any open cases given to them individually earlier, in a small line.
- **Case page:** the "Assign to committee members" box is gone. Assign the case to a committee under **Manage this case**; that committee's signed-in members get it automatically and the 3-member AI review starts as before.
  - If a case still has people given to it individually earlier, an **"Earlier individual assignments"** box lists them with **Remove**, so they can be cleaned up.
- **Server:** refuses new individual assignments with "Cases are assigned to committees, not to individual members…".
- **Committee console:** "Assigned to me" appears only for a member who still has open cases given to them individually earlier. Everyone else works from **My cases** (their committee's cases) and **Case reviews**.
- **Setting:** `INDIVIDUAL_ASSIGNMENT=false` (default) in `backend/.env`. Set `true` to bring back individual assignment.

**Delete committees, easier to find** (Admin → Committees)

- Every committee has a red **Delete** button next to "View members". The committee doesn't need to be opened.
- Clicking it asks "Delete …? This can't be undone. [Yes, delete] [Cancel]" right under the committee.
- Deletion is still refused while the committee has cases that aren't resolved, and the message names those cases.

Files, lines added or changed in:

- Backend:
  - `backend/src/services/caseAssignment.service.js`
  - `backend/src/config/env.js`
  - `backend/.env.example`
- Frontend:
  - `frontend/src/pages/AdminCommitteeMembers.jsx`
  - `frontend/src/components/CaseMemberAssignment.jsx`
  - `frontend/src/components/CommitteeLayout.jsx`
  - `frontend/src/pages/AdminCommittees.jsx`

# Changes — Supervisor's rule (high-profile cases only to the VC/Registrar) and the remaining gaps

**1. Only high-profile cases go to the Vice Chancellor and Registrar**

- A case is high-profile when it is rated **Critical**, is **against a Head of Department or senior management** (Dean, Director, Registrar, Treasurer, Controller, Pro-VC, VC…), or was **escalated** to the Senior Review Panel. These go to **both** offices.
- Every other case — including ordinary appeals, overdue cases and High-priority cases — stays with the **HRS Admin**.
- Later events on a high-profile case (appeal, overdue, priority raised) are added to its reasons so it comes back to the offices' attention.
- On startup, existing referrals for cases that are no longer high-profile are **retired**: they disappear from the VC/Registrar consoles, and opening one says the HRS Admin handles it. Referrals sent by hand or by escalation are kept.
- Setting: `SENIOR_FORWARDING=high-profile` (default). `broad` brings back the earlier, wider rules.

**2. Respondent's notice and written defence** (HEC Policy §8.4)

- New **Respondent** tab in the case's investigation tools. The committee writes the statement of charges (due within 3 days of taking up the case) and gets a private link for the respondent. If the respondent has an HRS account, the link is also emailed.
- The respondent opens the link (no account needed), reads the charges and sends a written defence within **7 days**. Late defences are accepted for a further 7 days and marked late.
- The defence (D1) is part of the evidence package the AI agent reads. If no defence came in, the proposal is told to proceed with care (ex parte).
- Links are single-use, expire, and can be withdrawn. Only a hash of each link is stored.

**3. Majority decision** (HEC Policy §8.7)

- When all three members have voted, at least two agree, and the AI check rejected the dissenting reason, the **Chairperson or the Admin** can record a **majority decision** ("Decide by majority" box on the review panel).
- The dissent (member, designation, reason) is kept with the decision: on the case, the timeline, "Decided by", and the decision letter ("majority of 3, HEC Policy §8.7").
- The built-in reason check also rejects "waited too long to report" and similar delay arguments.

**4. Committee appointment, gender, 30-day appeal**

- **VC appointment order** (HEC §7.2): record the order number and date when forming a committee, or later with **Record it / Edit** on the committee. Each card shows "VC order …" or "VC appointment order not recorded". The roster's composition checks gain "Appointed by the Vice Chancellor".
- **Gender (optional)** on the committee member's Profile. It is used only for the "at least one woman" check, which now shows met / not met / confirm instead of always "confirm". It is never shown on cases.
- **Appeal window is 30 days** (HEC Policy (Revised 2025) §11; AJK Act 2014 s.6). Existing installations are moved from 14 to 30 once on startup; Settings warns if it is set below 30.
- Policy name updated to "HEC Policy on Protection Against Harassment (Revised 2025)".

**5. Security**

- `LOGIN_OTP=staff` (new option): a one-time code is required at login for **Admin, Committee member, Vice Chancellor and Registrar** — the accounts that open case files. Students and staff filing complaints keep password-only login. The default is still `false` (no code at login).
- The **refresh token is kept in an httpOnly cookie** (not readable by page scripts), sent only to `/api/auth`. Logout clears it. `REFRESH_COOKIE_SAMESITE` (default `lax`; use `none` with HTTPS when the frontend and API are on different sites) and `REFRESH_TOKEN_IN_BODY` (default `false`) control it.
- **"Sign out of all devices"** now really works: every earlier session stops at once; the current device stays signed in. A password reset also signs out every device.
- **Account deletion is real.** Settings → Delete account sends a request (with an optional reason) that the user can withdraw. Admin → Users shows "N account deletion requests waiting"; **Delete account** removes the login and personal details (name, email, phone, registration number, designation, gender) and signs the person out everywhere. Case records are kept, as the university must retain them. Admin accounts, the last admin, and members still on a committee can't be deleted.

**6. Anonymous follow-up**

- Filing anonymously now gives a **follow-up code** (e.g. `ZYV3-886W-RH94`), shown once on the success screen with a Copy button. Only its hash is stored.
- New public page **/follow-up** (linked from the home and sign-in pages): with the case reference and code, the reporter sees the status, deadline, outcome and progress, and **reads and replies to the committee's messages** — still anonymous.
- The committee can now message anonymous reports filed with a code; the Messages tab explains that the reporter reads them on the follow-up page and gets no email. Wrong codes get the same answer as wrong case IDs, and guesses are rate-limited.

**7. Deadline reminders**

- Each night (00:15) the system emails the assigned committee's members and the admins about cases due within the reminder window (Settings → SLA, default 5 days), once per deadline. Emails contain only the case ID, the date and a sign-in link. Each person's "Deadline reminders" setting is respected.

**8. Automated tests**

- `cd backend && npm test` runs 20 tests:
  - unit tests: routing, composition checks, the reason check, majority rules, respondent notice states, login codes, follow-up codes;
  - API tests on a throwaway database (`MONGO_TEST_URI`, default `mongodb://127.0.0.1:27017/hrs_uok_test`): refresh cookie, sign out everywhere, anonymous follow-up, routing, account deletion. They are skipped when MongoDB isn't running.
- `npm run test:unit` runs only the unit tests.

**New settings** (`backend/.env`)

| Setting | Default | Meaning |
|---|---|---|
| `SENIOR_FORWARDING` | `high-profile` | `broad` = earlier, wider forwarding rules |
| `LOGIN_OTP` | `false` | `staff` = code for Admin/Committee/VC/Registrar; `true` = everyone |
| `REFRESH_COOKIE_SAMESITE` | `lax` | `none` when frontend and API are on different sites (HTTPS) |
| `REFRESH_TOKEN_IN_BODY` | `false` | also return the refresh token in JSON |
| `HEC_APPEAL_DAYS` | `30` | appeal window (was 14) |

**New API**

- `GET/POST /api/investigation/cases/:caseId/respondent`, `DELETE …/respondent/:noticeId`; public `GET/POST /api/respond/:token`
- `POST /api/reviews/cases/:caseId/majority`
- `PATCH /api/committees/:id/appointment`
- `POST /api/auth/sign-out-all`
- `GET/POST/DELETE /api/users/me/deletion`; `POST /api/users/:id/anonymise` (Admin)
- public `POST /api/follow-up`, `POST /api/follow-up/messages/:messageId/reply`

**New files**

- Backend:
  - `backend/src/models/RespondentNotice.js`
  - `backend/src/services/respondent.service.js`
  - `backend/src/services/followUp.service.js`
  - `backend/src/routes/respond.routes.js`
  - `backend/src/routes/followUp.routes.js`
  - `backend/test/unit.test.js`
  - `backend/test/api.test.js`
- Frontend:
  - `frontend/src/pages/RespondentDefence.jsx`
  - `frontend/src/pages/AnonymousFollowUp.jsx`

All other changes are additions inside existing files; nothing was removed.

# Changes — The Registrar replaces the Admin; high-profile cases go to the Vice Chancellor

**The Registrar is the administrator**

- There is no separate **Admin** role any more. The **Registrar** does everything the admin did:
  - reviews new reports and assigns them to committees;
  - forms, edits and deletes committees and records the VC's appointment order;
  - manages users (invites, suspensions, deletion requests) and settings;
  - forwards held messages, records majority decisions, and acts on the Vice Chancellor's remarks.
- The Registrar signs in and lands on the **Registrar console** (the former admin console: Dashboard, Complaints, Department cases, Committees, Committee members, Users, Reports, Settings).
- **Existing accounts:** every account that had the "Admin" role becomes a Registrar account automatically when the backend starts. The email and password stay the same, so `admin@uok.edu.pk` still signs in, now as the Registrar. `registrar@uok.edu.pk` signs in to the same console.
- **First-time setup:** the Register page offers "Registrar (first-time setup)" while no Registrar exists. Registering as "Admin" is refused.
- **Users page:** "Admin" is no longer in the role lists. You can invite another Registrar account.
- **Wording:** all screens, emails and messages say "the Registrar" or "Registrar's office" instead of "admin".
- Old `/registrar` links open the Registrar console.

**High-profile (sensitive) cases go to the Vice Chancellor**

- Critical cases, complaints against a Head of Department or senior management, and cases escalated to the Senior Review Panel are forwarded to the **Vice Chancellor only**.
- The Registrar already sees every case, so nothing is forwarded to a separate "Registrar's Office" any more. Earlier Registrar's Office referrals are closed automatically on startup. They are kept in the history.
- On the case page, the panel is now called **Vice Chancellor**. "Forward by hand" offers only the Vice Chancellor.
- The VC dashboard explains the rule. The VC's remarks go to the Registrar.

**Tests**

- `npm test` now runs 23 tests, including:
  - Admin accounts are moved to Registrar;
  - the Registrar can manage users, settings and committees, and a student can't;
  - registering as "Admin" is refused;
  - high-profile cases go to the Vice Chancellor only.

**Files**

- New: `backend/src/services/roleMigration.service.js`.
- Changed:
  - `backend/src/config/constants.js`: `ROLES.ADMIN` is now another name for the Registrar;
  - `backend/src/server.js`, `services/seniorRouting.service.js`, `services/seniorOffice.service.js`, `routes/senior.routes.js`, `services/devSeniorAccounts.js` (creates only the VC account in development), `services/chat.service.js`, `validators/auth.validator.js`, scripts;
  - wording in backend services and models;
  - frontend `App.jsx`, `services/authService.js`, `services/apiClient.js`, `pages/AdminUsers.jsx`, `pages/Register.jsx`, `pages/VcDashboard.jsx`, `components/SeniorReferralPanel.jsx`;
  - wording across the frontend pages.
- `frontend/src/pages/RegistrarDashboard.jsx` (the old Registrar's Office dashboard) is no longer used. It is kept in case you want it back.

# Changes — Security review and fixes

**Who can see a case** (HEC Policy §9, confidentiality)

- **Committee members** can open only:
  - cases on a committee they sit on;
  - cases the Registrar gave them personally;
  - cases whose review panel they sit on.

  Before, any committee member could list, read, change, add notes to, download documents for, and open the evidence of **every** case.
- Only the **Registrar** can assign or move a case between committees. A committee can't move its own case.
- **HODs** watch their department's progress only:
  - they no longer see who complained, the complaint text, who it is against, or the evidence;
  - a complaint against an HOD never appears to an HOD;
  - an HOD can't change their own department in the profile, which used to open another department's cases.
- **Appeals** can be filed only by the complainant or the respondent. Before, anyone signed in could appeal any resolved case.

**Sign-in**

- After **5 wrong passwords in a row** the account is locked for **15 minutes**, and the owner gets an email. `LOGIN_MAX_ATTEMPTS` and `LOGIN_LOCK_MIN` control this. Resetting the password lifts the lock.
- A missing account and a wrong password get the same answer, in about the same time. Whether an account is suspended is shown only after the right password.
- **6-digit codes:**
  - five wrong tries cancel a code;
  - a password-reset code can't be used to sign in, and a sign-in code can't reset a password;
  - codes are stored with a keyed hash and compared in constant time.
- Sign-in tokens accept only the expected signing algorithm.
- Failed sign-ins and lockouts are recorded in the audit log.

**Passwords and accounts**

- The server now enforces the password rule: 8–72 characters, with an upper-case letter, a number and a symbol. This applies when registering, resetting and changing a password.
- **Changing your password** signs out every other device; this device stays signed in.
- **"Forgot password?"** on the sign-in page now works. It goes to a new page where you enter your email, get a code, and set a new password. The link used to go nowhere.
- The sign-in **email can't be changed from the profile**. Before, someone with a stolen session could change it and then reset the password.
- **Invited accounts:**
  - no password is created, shown or written to the log any more;
  - the invite email tells the person to set their own password with "Forgot password".

**Server configuration and logs**

- With `NODE_ENV=production` the server **refuses to start** if `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` or `EVIDENCE_ENCRYPTION_KEY` are the `dev_…` values or shorter than 32 characters. It also refuses if the two JWT secrets are the same. `.env.example` explains how to generate them.
- In production, emails are **never written to the log**, because they can contain sign-in codes. Only a masked address and the subject are logged when sending fails.
- Witness and respondent link tokens are masked in the request log.
- All API answers are marked `Cache-Control: no-store`.
- New `.gitignore` keeps `backend/.env` and the evidence folder out of git.

**Files**

- **Evidence uploads** are checked by their **contents**, not just the name or declared type. A web page or program renamed to `photo.jpg` is refused, and so are empty files.
- Evidence downloads carry a sandbox Content-Security-Policy, so a file can never run scripts.

**Browser**

- The production build of the web app has a **Content-Security-Policy**. Only the app's own scripts run, and the page talks only to the HRS API. Google Fonts and the built-in PDF and evidence viewers still work. The policy isn't added in `npm run dev`.

**Tests**

- `npm test` now runs 33 tests. New ones cover:
  - committee members blocked from other committees' cases;
  - HOD redaction;
  - appeals by strangers refused;
  - lockout after wrong passwords;
  - reset codes cancelled after five wrong guesses;
  - weak passwords and email changes refused;
  - disguised uploads refused;
  - production secret checks;
  - keyed code hashes.

**New settings:** `LOGIN_MAX_ATTEMPTS` (5), `LOGIN_LOCK_MIN` (15), `ALLOW_UNSAFE_PRODUCTION` (only for a throwaway demo).

**New files:**

- `backend/src/utils/fileSignature.js`
- `frontend/src/pages/ForgotPassword.jsx`
- `.gitignore`

**Still to decide** (not code):

- Photos and recordings are still sent to Google Gemini when `GEMINI_API_KEY` is set. Set `AI_READ_EVIDENCE=false` to send only text, with contact details masked.
- Serve the site over HTTPS, so the secure cookie and HSTS take effect.
- Set a retention period for closed cases.

# Changes — Better phone layout (desktop unchanged)

Every change below applies only on phones (narrower than 640px). The case page's quick jumps also show on tablets, where its columns stack. A pixel-by-pixel comparison of all 33 pages at desktop size (1440px), before and after, came out identical.

**Every console** (Registrar, committee, student/staff, HOD, Vice Chancellor)

- The top bar with the menu button **stays at the top while you scroll**.
- The menu **opens over the page** with a dimmed background, instead of pushing the page down. Tapping outside it, choosing a page, or pressing Back/Escape closes it.
- The menu now has **"Signed in as … · Log out"** at the bottom. Before, there was no way to log out on a phone.
- The dark page header is more compact: smaller title and tighter spacing. More of each page fits on screen.
- Page margins are slightly narrower, with room at the bottom so the chat button never covers the last item.
- The chat button is a little smaller and sits closer to the corner.

**Lists instead of squeezed tables**

- **Complaints, the dashboard's recent complaints, Department cases and Users** show one card per row on phones. Before, they used a wide table that cut off columns and broke case numbers over three lines.
- Each case card shows the case number, status, category, department, filing date and committee, and the whole card opens the case.
- User cards show the name, role, email, department and joined date, with the Active/Suspended switch and deletion requests.

**Case page** (Registrar)

- A row of **quick jumps** at the top: Manage case, Overview, Committee review, Timeline, Investigation, Vice Chancellor, Documents. "Manage this case" is about 6,000 pixels down a phone screen, and this saves scrolling all the way there.

**Smaller fixes on phones**

- Count tiles (dashboards): tighter spacing, and a lone last tile fills the row.
- Filter chips (All / Open / Overdue …): one swipeable row instead of several wrapped rows.
- The report progress steps (Filed → Under investigation → Decision reached → Closed) line up, with a line between every step.
- Badges like "PANEL LEAD" no longer break in two.
- Card padding is slightly smaller, and form fields use 16px text, which is easier to read and stops iPhones zooming in.

**Files:**

- `frontend/src/index.css`: a phones-only section at the end.
- The five console layouts: `AdminLayout`, `CommitteeLayout`, `UserLayout`, `HodLayout` and `SeniorLayout`.
- `components/ChatWidget.jsx`.
- `pages/AdminComplaints.jsx`, `AdminDashboard.jsx`, `AdminDepartmentCases.jsx`, `AdminUsers.jsx`, `AdminComplaintDetail.jsx` and `UserReportDetail.jsx`.
