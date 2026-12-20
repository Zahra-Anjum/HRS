# Security audit — HRS-UOK

This document records what was checked, what was changed, and what still needs
action from the site owner. It reflects the code as supplied in the uploaded
archive. Re-run the checks after any change.

## 1. Summary

| Area | Result |
|---|---|
| Secrets in source | None found (pattern scan for API keys, private keys, DB URIs with passwords, tokens) |
| `.env` files in the archive | None. `.gitignore` excludes `.env` and `.env.*` (except `.env.example`) |
| API keys exposed to the browser | None. The Gemini key is read only by the backend. The frontend has no AI calls |
| Admin route protection | Every admin, committee, HOD and Vice-Chancellor router requires sign-in and a role |
| Object-level access (who may open which case) | Enforced in the services (case access, reporter ownership, evidence access) |
| Password storage | bcrypt, cost 12. Timing-safe comparison against a dummy hash for unknown accounts |
| Session tokens | JWT pinned to HS256. Access 15 min, refresh 7 days in an httpOnly cookie. Sign-out-everywhere via session version |
| Production secrets | The server refuses to start in production with weak or default secrets |
| Rate limiting | Global API limit, stricter auth limit, chatbot limit, public token-link limits |
| CORS | Single configured origin with credentials. Other origins receive no CORS grant |
| Security headers | Helmet: CSP, HSTS, nosniff, frame and referrer policies, COOP/CORP. Verified at runtime |
| Debug output | Stack traces only when not in production. Email codes are never logged in production |
| Dependencies | Frontend: 0 known vulnerabilities. Mobile: 3 moderate transitive advisories, 0 high or critical. Backend: 0 known vulnerabilities |
| Database | Connection string from environment only. Mongo query sanitisation enabled |
| Git history | **Not checked.** The archive contains no `.git` folder (see §5) |

## 2. Changes made in this pass

1. **Committee list restricted.** `GET /api/committees` returned every committee
   with member names to any signed-in account, including students. It now
   requires the Registrar or a committee member. The frontend only calls it from
   those two areas.
2. **Dev-only mail catcher removed.** `maildev` (three high-severity advisories)
   and its `mail` and `dev:all` scripts were removed. The app does not need them:
   without SMTP, email is written to the console in development and dropped
   (with a logged error) in production.
3. **Dependencies updated.**
   - Backend: upgraded Mongoose to 9.13.6 and node-cron to 4.6.0.
     `npm audit --omit=dev` now reports 0 vulnerabilities. `nodemailer`
     remains on 10.x. The mailer only uses `createTransport` and `sendMail`.
   - Frontend: `npm audit fix`. Now 0 known vulnerabilities. The Vite
     critical advisory was fixed, and the build, lint and tests all pass.
   - Mobile: `npm audit fix`. Now 0 high or critical. The Android bundle builds.
4. **Documentation.** This file, and a changelog entry.

## 3. Checked and found adequate (no change)

- **Authentication middleware** (`requireAuth`) re-reads the account on every
  request, so suspended accounts and signed-out sessions stop working at once.
- **Role checks** are applied at router level for the Registrar, committee,
  HOD, VC and reporter areas. The frontend `ProtectedRoute` adds a second layer.
- **Case access** is enforced in the services, not just the routes:
  - committee members see only cases on their committee or review panel;
  - reporters see only their own cases;
  - HODs see only their own department, and cannot act on cases against an HOD;
  - evidence files are decrypted only for permitted viewers, and each view is audit-logged.
- **Field whitelisting.** Case updates use an explicit allow-list. Profile
  updates whitelist the editable fields, and the login email cannot be changed.
- **Mass assignment.** The notification, privacy and settings updates spread
  the request body into the update, but the schema is strict and these routes
  are limited to the user's own settings or the Registrar. Left as is; see §4.
- **Injection.** `express-mongo-sanitize` runs on every request. Regex inputs
  are escaped. The validators use express-validator on every write endpoint.
- **XSS.** No `dangerouslySetInnerHTML`, `innerHTML` or `eval` anywhere in the
  client code. React escapes all output. Email is sent as plain text, and the
  HTML body is never built from user input. The CSP blocks inline scripts.
  Input is not HTML-stripped on the way in, because that would corrupt legitimate
  text such as "5 < 6"; the protection is at output.
- **Uploads.** Size and count limits, a type allow-list, and a file-signature
  check. Files are encrypted at rest (AES-256-GCM) and never served statically.
- **Public links.** Witness, respondent and follow-up tokens are stored as
  SHA-256 hashes, rate limited, and the token is masked in request logs.
- **Email codes.** One-time codes are stored as keyed hashes and compared in
  constant time. In production they are never written to the logs.

## 4. Open items (need owner action or a planned upgrade)

1. **Live database verification.** Mongoose 9 and node-cron 4 are installed and
   the database-free unit suite passes. Run the API suite against a real MongoDB
   instance and verify application startup and the scheduled job in deployment.
2. **Access tokens are stored in `localStorage`.** A cross-site script bug would
   expose them. The CSP and the React escaping above make this unlikely, but the
   safer design is to keep the access token in memory. This is a larger change
   and was not made.
3. **Mobile: 3 moderate advisories** remain in transitive Expo packages. They
   are not reachable from the app code. Re-check after the next Expo upgrade.
4. **Committee rosters are visible to committee members.** A committee member
   can see the full roster of every committee. This matches the current design,
   but confirm it is intended under the confidentiality policy.
5. **Demo passwords.** `Password123!` appears in `backend/.env.example` for
   demo seeding and the development Vice-Chancellor account. Neither applies in
   production (the dev account is skipped when `NODE_ENV=production`), but change
   `SEED_PASSWORD` and do not seed a live database.

## 5. Things only you can do

- **Check git history for secrets.** The archive has no `.git`. Run this in your
  repository:
  ```bash
  gitleaks git --verbose
  ```
  If a key or password is found in history, rotate it, even if the file was
  later deleted. Deleting it from the latest commit does not remove it from history.
- **Rotate any key you have pasted into chat, email or a shared document**,
  including the Gemini key, the Mongo password and the SMTP password.
- **Production checklist** (set in the host's environment, not in the repo):
  - `NODE_ENV=production`
  - `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` and `EVIDENCE_ENCRYPTION_KEY` set to
    random values of at least 32 characters, generated with
    `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`
  - `CLIENT_ORIGIN` set to your `https://` frontend address
  - `REFRESH_COOKIE_SAMESITE=none` only if the frontend and API are on different
    sites (this requires HTTPS)
  - `MONGO_URI` for a database user with access to this database only, with the
    host's IP range allow-listed
  - `SMTP_*` set, so login codes are emailed and not lost
  - `LOGIN_OTP=staff` or `true` to require a second factor
- **Restore secret scanning in CI** (e.g. `gitleaks` on each push) so a future
  leak is caught before it is pushed.

## 6. How this was verified

- Backend unit tests: 19 of 19 pass. The API tests (14) need a live MongoDB and
  were not run in this environment.
- Frontend: lint clean, production build passes, 4 of 4 component tests pass.
- Mobile: bridge tests 17 of 17 pass, and the Android bundle builds.
- Running server, checked with HTTP requests:
  - security headers present (CSP, HSTS, nosniff, frame, referrer, COOP/CORP);
  - CORS returns only the configured origin;
  - unauthenticated requests to `/api/committees` and `/api/settings` return 401;
  - 404 responses carry no stack trace;
  - the rate-limit headers are present.
