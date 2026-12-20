# HRS UOK — Harassment Reporting System

Front-end for the Harassment Reporting System, University of Kotli, AJK —
built with React 19, Vite, and Tailwind CSS v4, based on the project's SRS
document (v1.0).

## Pages included

- **`/`** — Landing page: introduces the system, the three-stage report →
  investigate → resolve process, confidentiality and HEC-compliance
  guarantees, who can use the platform, and the Gemini-powered chatbot.
- **`/login`** — Login page for registered students and faculty (email +
  password, with a one-time email code step, per REQ-AUTH-05/06).
- **`/register`** — Account creation for students and faculty, with a role
  selector and the password policy from REQ-AUTH-04.

These correspond to UC-01 (Register), UC-02 (Login), and the platform's
entry point, from Appendix A of the SRS.

This stage is front-end only — forms validate client-side and simulate a
submission; there is no backend or database wired up yet.

## Getting started

```bash
npm install
npm run dev        # local dev server
npm run build       # production build to /dist
npm run preview     # preview the production build
```

## Stack

- React 19 + React Router 7
- Vite 8
- Tailwind CSS v4 (via `@tailwindcss/vite`, no separate config file needed —
  theme tokens live in `src/index.css`)
- Fonts: Newsreader (serif, headings) + IBM Plex Sans (UI, body)

## Structure

```
src/
  components/
    Logo.jsx             — brand mark
    UniversityCrest.jsx  — University of Kotli seal
    Navbar.jsx           — landing page nav
    AuthLayout.jsx       — shared split-screen layout for login/register
  pages/
    Landing.jsx
    Login.jsx
    Register.jsx
  index.css          — Tailwind import + design tokens (@theme)
```

## Next steps

Wire these pages to the actual API (`/api/auth/register`, `/api/auth/login`,
MFA verification) once the backend service described in Section 6 of the
SRS (Node.js/Express, MongoDB, JWT) is ready.
