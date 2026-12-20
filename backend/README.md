# HRS-UOK Backend

Node.js / Express / MongoDB backend for the **Harassment Reporting System —
University of Kotli, AJK**, built for the `hrs-uok-frontend-complete`
React app. Implements a **service-oriented layered architecture** and
encodes the **HEC Anti-Harassment Policy, 2021** as first-class business
rules rather than ad-hoc checks scattered through the code.

## Architecture

Each domain is a self-contained "service" — its own model(s), a service
module holding all business logic, a controller that only translates
HTTP ↔ service calls, its own request validators, and its own route file.
Controllers never touch Mongoose directly; routes never contain logic.

```
Route → Middleware (auth/validate) → Controller → Service → Model → MongoDB
```

```
src/
  config/        env loading, DB connection, shared constants
  models/        Mongoose schemas
  services/      business logic (one file per domain — see below)
  controllers/   thin HTTP adapters over services
  routes/        one router per service, mounted under /api
  middleware/     auth (JWT + RBAC), validation, error handling, rate limits
  validators/    express-validator rule sets per domain
  utils/         AppError, response envelope, HEC policy rules, tokens, OTP, case-id
  jobs/          node-cron overdue sweep
  seed/          seed.js — demo users, committees and cases
```

| Service (frontend `services/*.js`) | Backend module | Route prefix |
|---|---|---|
| `authService` | `services/auth.service.js` | `/api/auth` |
| `userService` | `services/user.service.js` | `/api/users` |
| `complaintService` | `services/complaint.service.js` | `/api/complaints` |
| `committeeService` | `services/committee.service.js` | `/api/committees` |
| `analyticsService` | `services/analytics.service.js` | `/api/analytics` |
| `settingsService` | `services/settings.service.js` | `/api/settings` |
| `guidelinesService` | `services/guidelines.service.js` | `/api/content` |
| `chatService` | `services/chat.service.js` | `/api/assistant` |

This is a **modular monolith with hard service boundaries** (one Express
process). Each service module has no dependency on another service's
model or route internals — only on other services' public functions
(e.g. `complaint.service.js` calls `settings.service.js` to read the SLA).
That boundary is what lets any one of these be pulled out into its own
deployable microservice later without touching the others.

## HEC Anti-Harassment Policy, 2021 — encoded rules

All policy logic lives in **`src/utils/hecPolicy.js`**, the single source
of truth every service reads from:

1. **Sec. 5 — 30-day investigation window.** `computeInvestigationDeadline()`
   stamps every complaint's `deadline` at filing time. A daily cron job
   (`jobs/overdueChecker.job.js`) sweeps lapsed cases to `Overdue`.
2. **Sec. 6 — 14-day appeal window.** `canFileAppeal()` only allows an
   appeal within the configured window of the recorded `decisionDate`;
   `complaint.service.js` rejects late appeals with a clear reason.
3. **Sec. 4 — committee composition.** `validateCommitteeComposition()`
   enforces a minimum roster size and a named Chairperson before a new
   Inquiry Committee can be created.
4. **Sec. 7 — confidentiality.** `redactComplaintForViewer()` strips an
   anonymous complainant's identity for *every* viewer, and withholds the
   respondent's name from anyone but Admin/the assigned committee/the
   complainant themselves until the case has moved past initial triage.

SLA values (`investigationDays`, `appealDays`, `reminderDays`) are
configurable at runtime by Admin via `/api/settings/sla` — every service
reads them live rather than hard-coding the numbers, so a policy update
doesn't require a code change.

Every state-changing action (status change, committee assignment, appeal,
user suspension, login) is written to an **`AuditLog`** collection via
`services/audit.service.js`, giving the accountable paper trail HEC
inquiries expect.

## Auth model

- Registration is self-service for reporter roles (Student/Faculty/HOD/
  Staff/Committee member). Admin can also self-register — but only once:
  the register endpoint rejects `role: "Admin"` as soon as one Admin
  account exists, so it's a one-time bootstrap, not an open door. After
  that, further staff accounts are created via `POST /api/users/invite`.
- Login is **two-step**: `POST /api/auth/login` verifies the password and
  emails a 6-digit OTP; a session (access + refresh JWT) is only issued
  after `POST /api/auth/login/verify-otp` succeeds. If `SMTP_HOST` isn't
  set in `.env`, the OTP is printed to this terminal instead of emailed —
  see "Email delivery" below.
- Role-based access control (`middleware/auth.middleware.js`) gates every
  route — see the table below.

## Email delivery

By default, no real email is sent — OTP codes and password-reset codes are
printed to the backend console as `[DEV EMAIL — no SMTP configured] ...`.
This is intentional so the project runs with zero external setup.

To send real email, fill in the SMTP block in `.env`:

```bash
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=you@gmail.com
SMTP_PASS=your16characterapppassword   # Gmail: Google Account > Security > App passwords
SMTP_FROM="HRS-UOK <no-reply@uok.edu.pk>"
```

Any standard SMTP provider works the same way (Mailtrap for testing,
Outlook, a university mail server, SendGrid's SMTP relay, etc.) — just
change the host/port/credentials. If the SMTP send fails for any reason,
the code still falls back to printing to the console so you're never
locked out.

## Registrar account (the administrator)

The Registrar administers HRS UOK — there is no separate Admin role. Any
account that still has the old "Admin" role becomes a Registrar account
automatically when the backend starts.

The **first** Registrar account can be created two ways:

1. **Self-register** — go to `/register` on the frontend; while no Registrar
   exists yet, a "Registrar (first-time setup)" option appears in the role
   picker. It disappears once a Registrar exists.
2. **CLI** (useful for local setup or recovering access):
   ```bash
   npm run create-admin -- --email you@uok.edu.pk --password "Something123!" --name "Your Name"
   ```
   If a Registrar already exists, this **updates** that account's email/password
   instead of creating a second one. To fully reset and re-open the
   self-registration slot instead, run:
   ```bash
   npm run reset-admin
   ```

## Setup

```bash
cd backend
cp .env.example .env      # edit MONGO_URI / JWT secrets / SMTP as needed
npm install
npm run seed:fresh        # wipes and repopulates demo data (matches the UI's mock data)
npm run dev                # nodemon, http://localhost:5000
```

Demo accounts (after seeding), password for all: `Password123!`

| Email | Role |
|---|---|
| ali.hassan@uok.edu.pk | Student |
| ayesha.raza@committee.uok.edu.pk | Committee member |
| registrar@uok.edu.pk | Registrar (administrator) |
| admin@uok.edu.pk | Registrar (the old Admin account) |
| vc@uok.edu.pk | Vice Chancellor |

Health check: `GET /health` · Root info: `GET /`

## API summary

All responses use the envelope `{ success, message, data }`. Errors use
`{ success: false, message, code, details? }`.

```
POST   /api/auth/register
POST   /api/auth/login                 -> { requiresOtp: true, ... }
POST   /api/auth/login/verify-otp      -> { accessToken, refreshToken, user }
POST   /api/auth/refresh
POST   /api/auth/logout                [auth]
POST   /api/auth/password-reset
POST   /api/auth/password-reset/confirm
POST   /api/auth/change-password       [auth]
GET    /api/auth/me                    [auth]

GET    /api/users                      [Registrar]
POST   /api/users/invite               [Registrar]
PATCH  /api/users/:id/status           [Registrar]
GET    /api/users/me                   [auth]
PATCH  /api/users/me                   [auth]
GET/PATCH /api/users/me/notifications  [auth]
GET/PATCH /api/users/me/privacy        [auth]

GET    /api/complaints                 [Registrar, Committee member]
GET    /api/complaints/me              [Student, Faculty, HOD, Staff]
GET    /api/complaints/:id             [auth — owner or privileged]
POST   /api/complaints                 [Student, Faculty, HOD, Staff]
PATCH  /api/complaints/:id             [Registrar, Committee member]
POST   /api/complaints/:id/timeline    [Registrar, Committee member]
POST   /api/complaints/:id/appeal      [auth]

GET    /api/committees                 [auth]
GET    /api/committees/eligible-chairs [Registrar]
POST   /api/committees                 [Registrar]
GET    /api/committees/me/cases        [Committee member]
PATCH  /api/committees/me/cases/:caseId [Committee member]

GET    /api/analytics/admin-overview   [Registrar]
GET    /api/analytics/reports-overview [Registrar]

GET/PATCH /api/settings*               [Registrar]

GET    /api/content/inquiry-guidelines [auth]
GET    /api/content/inquiry-faq        [auth]

POST   /api/assistant/messages         [auth]
```

## Security measures

- `helmet`, `cors` (locked to `CLIENT_ORIGIN`), `express-mongo-sanitize`
  (NoSQL injection), `express-rate-limit` (global + tighter on auth
  routes), request body size cap.
- Passwords hashed with `bcryptjs` (cost 12); never returned in any
  response (`toJSON` transform strips `passwordHash`/OTP fields).
- JWT access tokens are short-lived (15m default); refresh tokens (7d)
  rotate the session without re-entering a password.
- All input validated with `express-validator` before it reaches a
  service.

## Connecting the existing frontend

Set the frontend's `VITE_API_BASE_URL` to this server's `/api` root
(e.g. `http://localhost:5000/api`) and swap each `services/*.js` file's
mocked `request(...)` calls for real `fetch`/`axios` calls to the
endpoints above — the response shapes were designed to match what the
mock services already return, so page components should not need
changes.

## Tests

```bash
npm test            # unit tests + API tests (API tests are skipped if MongoDB isn't running)
npm run test:unit   # unit tests only
```

The API tests use a throwaway database, `MONGO_TEST_URI` (default
`mongodb://127.0.0.1:27017/hrs_uok_test`), which is dropped before and after the run.
