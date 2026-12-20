import AsyncStorage from "@react-native-async-storage/async-storage";
import { CONNECT_TIMEOUT_MS, DEFAULT_WEB_APP_URL, STORAGE_KEYS } from "../config";

const URL_PATTERN = /^(https?):\/\/([^/?#:\s]+)(?::(\d+))?([/?#].*)?$/i;

/** Splits an http(s) URL into its parts without relying on a URL polyfill. */
export function parseUrl(url) {
  const match = URL_PATTERN.exec(String(url || "").trim());
  if (!match) return null;
  const [, protocol, hostname, port, rest] = match;
  const lowerProtocol = protocol.toLowerCase();
  return {
    protocol: lowerProtocol,
    hostname: hostname.toLowerCase(),
    port: port || "",
    path: rest || "/",
    origin: `${lowerProtocol}://${hostname.toLowerCase()}${port ? `:${port}` : ""}`,
  };
}

/**
 * Turns what someone typed ("192.168.1.5:5173", "hrs.example.com/") into a
 * clean base URL ("http://192.168.1.5:5173"), or returns null if it isn't one.
 */
export function normalizeServerUrl(input) {
  let value = String(input || "").trim();
  if (!value) return null;
  if (!/^https?:\/\//i.test(value)) value = `http://${value}`;
  value = value.replace(/\/+$/, "");
  const parsed = parseUrl(value);
  if (!parsed) return null;
  const path = parsed.path === "/" ? "" : parsed.path.replace(/\/+$/, "");
  return `${parsed.origin}${path}`;
}

/** True when `url` points at the same site (host) as the configured server. */
export function isSameSite(url, serverUrl) {
  const a = parseUrl(url);
  const b = parseUrl(serverUrl);
  return Boolean(a && b && a.hostname === b.hostname);
}

export async function getServerUrl() {
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEYS.serverUrl);
    return saved || DEFAULT_WEB_APP_URL || null;
  } catch {
    return DEFAULT_WEB_APP_URL || null;
  }
}

export async function saveServerUrl(url) {
  await AsyncStorage.setItem(STORAGE_KEYS.serverUrl, url);
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CONNECT_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks that the HRS UOK website answers at `url`, and whether its API is
 * reachable through the same address (which is how `npm run dev:mobile`
 * serves it). The API check is advisory: a production deployment may host
 * the API on a different domain.
 * @returns {Promise<{ siteOk: boolean, apiOk: boolean, error?: string }>}
 */
export async function testServer(url) {
  try {
    const res = await fetchWithTimeout(url, { method: "GET" });
    if (res.status >= 500) {
      return { siteOk: false, apiOk: false, error: `The server answered with an error (${res.status}).` };
    }
  } catch (err) {
    const timedOut = err?.name === "AbortError";
    return {
      siteOk: false,
      apiOk: false,
      error: timedOut
        ? "No response. Check the address, and that your phone and computer are on the same Wi-Fi."
        : "Couldn't connect. Check the address, and that the web app is running with `npm run dev:mobile`.",
    };
  }

  const origin = parseUrl(url)?.origin;
  try {
    const api = await fetchWithTimeout(`${origin}/api/auth/admin-exists`, { method: "GET" });
    const isJson = (api.headers.get("content-type") || "").includes("application/json");
    return { siteOk: true, apiOk: api.ok && isJson };
  } catch {
    return { siteOk: true, apiOk: false };
  }
}
