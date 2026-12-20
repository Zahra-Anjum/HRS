export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api";

// -----------------------------------------------------------------------
// Session/token storage
// -----------------------------------------------------------------------

const ACCESS_TOKEN_KEY = "hrs_uok_access_token";
const REFRESH_TOKEN_KEY = "hrs_uok_refresh_token";
const USER_KEY = "hrs_uok_user";

export const authStorage = {
  getToken() {
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  },
  setToken(token) {
    localStorage.setItem(ACCESS_TOKEN_KEY, token);
  },
  // The refresh token now lives in an httpOnly cookie the page can't read.
  // A token left in localStorage by an older version is used once, then removed.
  getRefreshToken() {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  },
  /** True while someone is signed in on this device (so a silent refresh is worth trying). */
  hasSession() {
    return Boolean(localStorage.getItem(USER_KEY) || localStorage.getItem(ACCESS_TOKEN_KEY));
  },
  getUser() {
    const raw = localStorage.getItem(USER_KEY);
    const user = raw ? JSON.parse(raw) : null;
    // The separate Admin role was replaced by the Registrar.
    if (user && user.role === "Admin") user.role = "Registrar";
    return user;
  },
  setUser(user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },
  setSession({ accessToken, user }) {
    if (accessToken) localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    localStorage.removeItem(REFRESH_TOKEN_KEY); // kept in the httpOnly cookie instead
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  },
  clearToken() {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  },
};

/**
 * Core HTTP call to the backend. Unwraps the `{ success, message, data }`
 * envelope every endpoint returns and throws a plain Error (with the
 * server's message) on failure, so callers can keep doing
 * `.catch((err) => setError(err.message))` exactly like the old mock did.
 */
async function http(path, { method = "GET", body, isRetry = false } = {}) {
  const headers = { "Content-Type": "application/json" };
  const token = authStorage.getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: "include", // sends the httpOnly refresh cookie to /api/auth
    });
  } catch {
    throw new Error("Can't reach the server. Check your connection and try again.");
  }

  // Access token expired mid-session — try a silent refresh once, then replay the request.
  if (response.status === 401 && !isRetry && authStorage.hasSession() && !/^\/auth\/(refresh|login|register|logout|password-reset)/.test(path)) {
    const refreshed = await tryRefresh();
    if (refreshed) return http(path, { method, body, isRetry: true });
  }

  const isJson = response.headers.get("content-type")?.includes("application/json");
  const payload = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    const message = payload?.message || `Request failed (${response.status}).`;
    const error = new Error(message);
    error.status = response.status;
    error.details = payload?.details;
    throw error;
  }

  return payload?.data;
}

async function tryRefresh() {
  try {
    const legacy = authStorage.getRefreshToken();
    const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(legacy ? { refreshToken: legacy } : {}),
      credentials: "include",
    });
    if (!res.ok) throw new Error("refresh failed");
    const payload = await res.json();
    authStorage.setSession(payload.data);
    return true;
  } catch {
    authStorage.clearToken();
    return false;
  }
}

/**
 * Like http(), but for requests that aren't JSON in / JSON out:
 * multipart uploads (FormData) and binary downloads (Blob). The browser
 * sets the multipart Content-Type boundary itself, so we don't.
 */
async function rawHttp(path, { method = "GET", formData, headers = {}, expect = "json", isRetry = false } = {}) {
  const allHeaders = { ...headers };
  const token = authStorage.getToken();
  if (token) allHeaders.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { method, headers: allHeaders, body: formData, credentials: "include" });
  } catch {
    throw new Error("Can't reach the server. Check your connection and try again.");
  }

  if (response.status === 401 && !isRetry && authStorage.hasSession()) {
    const refreshed = await tryRefresh();
    if (refreshed) return rawHttp(path, { method, formData, headers, expect, isRetry: true });
  }

  if (!response.ok) {
    const isJson = response.headers.get("content-type")?.includes("application/json");
    const payload = isJson ? await response.json().catch(() => null) : null;
    const error = new Error(payload?.message || `Request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }

  if (expect === "blob") return response.blob();
  const payload = await response.json().catch(() => null);
  return payload?.data;
}

export const api = {
  get: (path) => http(path, { method: "GET" }),
  post: (path, body) => http(path, { method: "POST", body }),
  patch: (path, body) => http(path, { method: "PATCH", body }),
  del: (path) => http(path, { method: "DELETE" }),
  /** POST a FormData (multipart) body, e.g. evidence files. */
  upload: (path, formData, headers) => rawHttp(path, { method: "POST", formData, headers }),
  /** GET a protected file as a Blob (an <img src> can't send our auth header). */
  blob: (path) => rawHttp(path, { method: "GET", expect: "blob" }),
};

/**
 * Legacy shim so any leftover call sites written for the old mock
 * `request(value)` helper (which just resolved a static value) keep working.
 */
export function request(resolvedValue) {
  return Promise.resolve(resolvedValue);
}
