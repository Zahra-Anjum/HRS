# HRS UOK — Mobile app (React Native / Expo)

The Android and iOS app for HRS UOK. It runs the **same React web frontend**
(`../frontend`) inside a native WebView, so every page, role, form and API
call works exactly as it does in the browser. Nothing in the web app or the
backend had to change.

A WebView alone can't do everything a browser does, so the app adds native
code for those parts:

| Web app does…                                         | In a plain WebView…               | This app…                                                                 |
| ----------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------- |
| Downloads (case PDFs, CSV exports, evidence, my data) | nothing happens                   | shows a native sheet: **Open**, **Save to device**, **Share**             |
| Shows PDFs in an `<iframe>`                           | blank (Android) / page 1 only (iOS) | shows an **Open PDF** card that opens the full PDF in the phone's viewer |
| —                                                     | Android back button exits the app | closes the open viewer / chat / menu first, then goes back, then asks before exiting |
| Evidence upload (`<input type="file">`)               | —                                 | camera, gallery and files, with permission prompts                       |
| External links (`mailto:`, other sites)               | open inside the app               | open in the phone's browser / mail app                                    |
| —                                                     | raw error page when offline       | branded offline / can't-connect screen with **Try again**, auto-reload when back online |

Login sessions work exactly as in the browser (a short-lived token in the
WebView's storage, renewed through a secure httpOnly cookie), so you stay
signed in between app launches.

## Requirements

- **Node.js 20.19.4 or newer** (React Native 0.86 requires it; Node 22 LTS recommended).
  The web app and backend still work on Node 18, but the mobile tooling doesn't.
- A phone with **Expo Go** installed ([Android](https://play.google.com/store/apps/details?id=host.exp.exponent) / [iOS](https://apps.apple.com/app/expo-go/id982107779)), on the **same Wi-Fi** as your computer.
- MongoDB running, as for the web app.

## Run it on your phone (development)

From the project root (`hrs-uok-fullstack/`):

```bash
npm run install:all      # web app + backend (skip if already done)
npm run install:mobile   # this app
npm run seed             # demo data (skip if already done)

npm run dev:mobile       # backend + frontend, reachable from your phone
```

`dev:mobile` prints a **Network** address, for example:

```
➜  Network: http://192.168.1.5:5173/
```

In a **second terminal**:

```bash
npm run mobile           # starts Expo and shows a QR code
```

Scan the QR code with Expo Go (Android) or the Camera app (iOS). On first
launch the app asks for the server address — enter the Network address from
above. Log in as usual. If a 6-digit code is asked for (when creating an
account, or with `LOGIN_OTP` turned on), it is printed in the backend
terminal during development, same as on the web.

> **Windows:** the first time, Windows Firewall asks whether to allow Node.js
> on networks. Allow it on **Private networks**, otherwise your phone can't
> reach port 5173.

### Why `dev:mobile` instead of `dev`?

`frontend/.env` points the API at `http://localhost:5000/api`. On a phone,
`localhost` means the phone itself, so API calls would fail. `dev:mobile`
runs Vite with `--host` (reachable on your network) and in `mobile` mode,
which loads `frontend/.env.mobile` (`VITE_API_BASE_URL=/api`). The Vite dev
server then forwards `/api` to the backend (see `frontend/vite.config.js`).
`npm run dev` is unchanged.

## Build an installable APK (Android)

**With EAS (cloud build, easiest):**

```bash
npm install -g eas-cli
cd mobile
eas login                # free Expo account
npm run build:apk        # = eas build -p android --profile preview
```

EAS gives you a download link for the `.apk` to install on any Android phone.

**Locally (needs Android Studio + JDK 17):**

```bash
cd mobile
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
# → android/app/build/outputs/apk/release/app-release.apk
```

The installed app shows its own name (**HRS UOK**), icon and splash screen;
in Expo Go you see Expo's instead.

## Using it with a deployed server

When the web app and API are hosted (e.g. frontend on Vercel/Netlify,
backend on Render/Railway — see "Deploying separately" in the root README):

1. Set `extra.webAppUrl` in `app.json` to the frontend's **HTTPS** address.
   The app then opens straight into the site with no setup screen.
2. For a production release, remove the development-only plain-HTTP
   allowances: `usesCleartextTraffic` (expo-build-properties plugin) and
   `NSAppTransportSecurity` → `NSAllowsArbitraryLoads` in `app.json`.

## Project structure

```
mobile/
  App.js                         splash screen, picks setup vs. web screen
  app.json                       name, icons, permissions, plugins
  eas.json                       EAS build profiles (preview = APK)
  assets/                        icon, adaptive icon, splash, university seal
  src/
    screens/WebAppScreen.js      hosts the web app; back button, links, files, offline
    screens/ServerSetupScreen.js first-launch server address (tested before saving)
    bridge/injectedScript.js     JS injected into the web page (downloads, PDFs, back)
    services/fileService.js      write / open / save / share files natively
    services/serverStore.js      saved server address + connection test
    components/                  download sheet, iOS file viewer, error screen, progress bar
  test/bridge.test.mjs           tests for the injected bridge (npm test)
```

### How downloads work

The web app saves files by clicking `<a download href="blob:…">`. The
injected script intercepts that click, reads the file in 768 KB base64
chunks and posts them to React Native, which appends each chunk to a file in
the app's cache (so a 25 MB evidence video never sits in memory as one
string). The native sheet then opens, saves (Android: a folder you pick
once, e.g. Downloads; iOS: Save to Files) or shares it.

## Tests

```bash
cd mobile
npm test
```

## Troubleshooting

- **"Couldn't connect" on the setup screen** — phone and computer on the
  same Wi-Fi? Firewall allowing Node.js (see above)? Use the *Network*
  address, not `localhost`. University/guest Wi-Fi often blocks
  device-to-device traffic; a phone hotspot works as a fallback.
- **"Website found, API not reachable"** — you started `npm run dev`
  instead of `npm run dev:mobile`, or the backend isn't running.
- **Expo Go says the project is incompatible** — Expo Go only supports the
  latest Expo SDK. This project uses SDK 57; update Expo Go from the store.
- **Change the server address later** — if the app can't load, the error
  screen has **Change server address**. To reset completely, clear the
  app's storage in your phone's settings.
- **Inspect the web page** — in development the WebView is debuggable:
  Android via `chrome://inspect` in desktop Chrome; iOS via Safari →
  Develop menu.
