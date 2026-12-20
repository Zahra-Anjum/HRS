// Auth service — talks to the Auth service boundary on the backend
// (POST /api/auth/*).

import { api, authStorage } from "./apiClient.js";

const FRONTEND_TO_BACKEND_ROLE = {
  student: "Student",
  faculty: "Faculty",
  hod: "HOD",
  committee: "Committee member",
  admin: "Registrar", // the one-time "Registrar (first-time setup)" option
};

/** Where each backend role lands right after authentication. */
export const ROLE_HOME = {
  Registrar: "/admin", // the Registrar administers HRS UOK
  Admin: "/admin", // older sessions saved before the Registrar took over
  "Committee member": "/committee",
  Student: "/student",
  Faculty: "/faculty",
  HOD: "/hod",
  Staff: "/reports",
  "Vice Chancellor": "/vc",
};

/**
 * @param {{ identifier: string, password: string }} credentials
 * Step 1 of login: verifies the password and triggers a one-time code.
 * Does NOT create a session yet — call verifyLoginOtp() next.
 */
export function login({ identifier, password }) {
  return api.post("/auth/login", { identifier, password }).then((result) => {
    // No one-time code at login: the password alone signs you in.
    if (result && !result.requiresOtp && result.accessToken) authStorage.setSession(result);
    return result;
  });
}

/**
 * Step 2 of login: submit the 6-digit code emailed/logged for the account
 * started in login(). On success this actually establishes the session.
 * @param {{ identifier: string, otp: string }} args
 */
export function verifyLoginOtp({ identifier, otp }) {
  return api.post("/auth/login/verify-otp", { identifier, otp }).then((result) => {
    authStorage.setSession(result);
    return result;
  });
}

/**
 * Step 1 of registration: submits the form and triggers a one-time code
 * emailed to the address given. Does NOT create a session (or, on the
 * backend, the account itself) yet — call verifyRegistrationOtp() next.
 * @param {{ name: string, role: string, password: string, [key: string]: unknown }} payload
 * `role` is one of the frontend's lowercase keys (student/faculty/hod/committee);
 * `regNumber` (students) or `email` (everyone else) comes from whichever
 * identifier field that role's form collected.
 */
export function registerStart(payload) {
  const backendRole = FRONTEND_TO_BACKEND_ROLE[payload.role] || payload.role;
  const email =
    payload.email || (payload.regNumber ? `${payload.regNumber.replace(/\s+/g, "").toLowerCase()}@students.uok.edu.pk` : undefined);

  return api.post("/auth/register", {
    name: payload.name,
    email,
    password: payload.password,
    role: backendRole,
    regNumber: payload.regNumber,
    department: payload.department,
  });
}

/**
 * Step 2 of registration: submit the 6-digit code emailed in step 1. On
 * success this creates the account and establishes the session.
 * @param {{ identifier: string, otp: string }} args
 */
export function verifyRegistrationOtp({ identifier, otp }) {
  return api.post("/auth/register/verify-otp", { identifier, otp }).then((result) => {
    authStorage.setSession(result);
    return result;
  });
}

export function logout() {
  return api.post("/auth/logout").catch(() => null).finally(() => authStorage.clearToken());
}

/** Ends every other session (all devices); this device gets a fresh session. */
export function signOutAllDevices() {
  return api.post("/auth/sign-out-all").then((result) => {
    authStorage.setSession(result);
    return result;
  });
}

/** @param {string} email */
export function requestPasswordReset(email) {
  return api.post("/auth/password-reset", { email });
}

/** @param {{ email: string, otp: string, newPassword: string }} payload */
export function resetPassword(payload) {
  return api.post("/auth/password-reset/confirm", payload);
}

export function isAuthenticated() {
  return Boolean(authStorage.getToken());
}

/** Whether HRS-UOK already has a Registrar account — the Register page uses
 * this to decide whether to still offer the one-time Registrar signup option. */
export function checkAdminExists() {
  return api.get("/auth/admin-exists").then((result) => Boolean(result?.exists));
}

/** The signed-in user's { id, name, role, department } from the last login. */
export function getCurrentUser() {
  return authStorage.getUser();
}
