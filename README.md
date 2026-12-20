# HRS-UOK — Full Stack

Harassment Reporting System, University of Kotli AJK. React/Vite frontend
+ a Node.js/Express/MongoDB backend, wired together and meant to be run
as one project.

```
hrs-uok-fullstack/
  frontend/   the existing hrs-uok-frontend-complete React app (services/*.js now call the real API)
  backend/    service-oriented Express + MongoDB API, HEC Anti-Harassment Policy 2021 rules baked in
  mobile/     React Native (Expo) app for Android/iOS that runs the same frontend natively
```

See `backend/README.md` for backend architecture details and the full API
reference. This file covers running both together.

## The error you hit (`MODULE_NOT_FOUND`)

That happens when a server is started **before its dependencies are
installed** — `require('express')` (or any other package) can't resolve
because `node_modules/` doesn't exist yet. It is not a bug in the code;
it's a missing `npm install`. Follow the steps below in order and it
won't recur (I reproduced and confirmed this while preparing this
package: fresh clone → `node src/server.js` → the exact same
`MODULE_NOT_FOUND` trace → fixed by `npm install`).

## Prerequisites

- Node.js 18+
- A MongoDB instance — either local (`mongod` running on
  `127.0.0.1:27017`) or a free MongoDB Atlas cluster. Put its connection
  string in `backend/.env` as `MONGO_URI`.
- Optional: a Google Gemini API key (free at https://aistudio.google.com/apikey)
  in `backend/.env` as `GEMINI_API_KEY`, for the AI chatbot and the
  AI-suggested case solutions. Without it both still work using built-in
  answers and built-in HEC policy rules.

## Run it

```bash
# from the hrs-uok-fullstack/ root
npm run install:all     # installs backend/ and frontend/ dependencies
npm run seed             # populates MongoDB with demo users/committees/complaints
npm run dev               # starts backend (:5000) and frontend (:5173) together
```

Open http://localhost:5173. The frontend is already configured
(`frontend/.env` → `VITE_API_BASE_URL=http://localhost:5000/api`) to talk
to the backend.

Demo accounts (password `Password123!` for all, after seeding; this is the `SEED_PASSWORD` value in `backend/.env.example`, so copy it to `backend/.env`):

| Email | Role |
|---|---|
| ali.hassan@uok.edu.pk | Student |
| ayesha.raza@committee.uok.edu.pk | Committee member (Chairperson, Inquiry Committee A) |
| bilal.ahmed@committee.uok.edu.pk | Committee member (Inquiry Committee A) |
| sana.tariq@committee.uok.edu.pk | Committee member (Inquiry Committee A) |
| registrar@uok.edu.pk | Registrar — administers HRS (committees, cases, users, settings) |
| admin@uok.edu.pk | Registrar (the old Admin account, moved to the Registrar role) |
| vc@uok.edu.pk | Vice Chancellor — receives high-profile cases |

A case assigned to a committee goes to 3 of its members, who agree or
disagree with the AI-suggested solution under **Committee console → Case
reviews** (see the latest section of `CHANGES.md`).

Login is two-step: enter email + password, then a 6-digit code. In this
dev setup the code isn't actually emailed — it's printed to the
**backend terminal** (`[DEV OTP] ... login code: 123456`); copy it into
the code field on the login page.

If you'd rather run each side separately:

```bash
npm run dev:backend     # http://localhost:5000
npm run dev:frontend    # http://localhost:5173
```

## Mobile app (Android / iOS)

`mobile/` is a React Native (Expo) app that runs this same frontend inside a
native WebView, with native downloads, PDF viewing, camera/file uploads and
Android back-button handling added around it. All functionality is the web
app's own. Needs **Node 20.19.4+**.

```bash
npm run install:mobile   # once
npm run dev:mobile       # backend + frontend, reachable from your phone on the same Wi-Fi
npm run mobile           # in a second terminal: scan the QR code with Expo Go
```

Enter the **Network** address that `dev:mobile` prints (e.g.
`http://192.168.1.5:5173`) when the app asks. Full guide, APK builds and
troubleshooting: `mobile/README.md`.

## What changed in the frontend

The original `hrs-uok-frontend-complete` app was a UI-only prototype —
every `src/services/*.js` file returned static/local mock data via a
fake `request()` helper, and there was no `.env`/`node_modules` for a
backend at all. To connect it to a real API:

- `src/services/apiClient.js` now does real `fetch` calls, stores the
  JWT access/refresh tokens, and auto-refreshes an expired access token.
- Every other `src/services/*.js` file now calls the matching backend
  endpoint instead of a local array, adapting field shapes where the
  mock and the backend differed (see inline comments in those files) —
  e.g. evidence items, date formatting, and the committee dashboard's
  case-outcome status.
- `src/pages/Login.jsx` gained the OTP entry step the backend's two-factor
  login actually requires (the original mock only simulated "code sent"
  and stopped there), plus a redirect to the right dashboard by role.

**Route protection:** every page except the public ones (landing, login, register, witness/respondent links, follow-up, forgot password) is wrapped in `ProtectedRoute`, which checks sign-in and role. A user who opens a page their role cannot use is redirected to their own home. The committee console reads the committee from the signed-in user rather than assuming one.

## Deploying separately

If frontend and backend end up on different hosts, set
`frontend/.env`'s `VITE_API_BASE_URL` to the backend's public `/api` URL,
and `backend/.env`'s `CLIENT_ORIGIN` to the frontend's public URL (for
CORS).
