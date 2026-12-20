import Constants from "expo-constants";

/**
 * Where the HRS UOK web frontend is served from.
 *
 * Leave `extra.webAppUrl` in app.json empty during development: the app
 * then asks for the address on first launch (e.g. the "Network" URL Vite
 * prints when you run `npm run dev:mobile`, like http://192.168.1.5:5173).
 *
 * For a release build, set it to your deployed HTTPS frontend URL so the
 * app opens straight into the site.
 */
export const DEFAULT_WEB_APP_URL = (Constants.expoConfig?.extra?.webAppUrl || "").trim();

/** Appended to the WebView user agent so server logs can tell app traffic apart. */
export const USER_AGENT_SUFFIX = `HRSUOKApp/${Constants.expoConfig?.version || "1.0.0"}`;

export const STORAGE_KEYS = {
  serverUrl: "hrs_uok_mobile_server_url",
  androidSaveDirUri: "hrs_uok_mobile_save_dir",
};

/** How long the server-setup screen waits before declaring an address unreachable. */
export const CONNECT_TIMEOUT_MS = 8000;
