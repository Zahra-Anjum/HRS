import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthLayout from "../components/AuthLayout.jsx";
import { requestPasswordReset, resetPassword } from "../services/authService.js";

const PASSWORD_RULE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}$/;
const inputClass =
  "mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none";

function errorText(err, fallback) {
  return err?.details?.[0]?.message || err?.message || fallback;
}

/**
 * Forgot password: email → 6-digit code → new password. Also how invited
 * accounts set their first password (no password is ever emailed).
 */
function ForgotPassword() {
  const navigate = useNavigate();
  const [step, setStep] = useState("email"); // email | code | done
  const [email, setEmail] = useState("");
  const [form, setForm] = useState({ otp: "", password: "", confirm: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function sendCode(event) {
    event.preventDefault();
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter the email address of your account.");
    setBusy(true);
    requestPasswordReset(email.trim())
      .then(() => setStep("code"))
      .catch((err) => setError(errorText(err, "Couldn't send the code. Please try again.")))
      .finally(() => setBusy(false));
  }

  function save(event) {
    event.preventDefault();
    setError("");
    if (!/^\d{6}$/.test(form.otp.trim())) return setError("Enter the 6-digit code from the email.");
    if (!PASSWORD_RULE.test(form.password)) {
      return setError("Use 8–72 characters, including an upper-case letter, a number and a symbol.");
    }
    if (form.password !== form.confirm) return setError("The two passwords don't match.");
    setBusy(true);
    resetPassword({ email: email.trim(), otp: form.otp.trim(), newPassword: form.password })
      .then(() => setStep("done"))
      .catch((err) => setError(errorText(err, "That didn't work. Please try again.")))
      .finally(() => setBusy(false));
  }

  return (
    <AuthLayout>
      <h1 className="font-serif text-2xl text-ink">{step === "done" ? "Password changed" : "Set a new password"}</h1>

      {step === "email" && (
        <form onSubmit={sendCode} className="mt-6 space-y-4">
          <p className="text-sm leading-relaxed text-text-soft">
            Enter your account's email address. If an account exists, we'll email a 6-digit code to set a new password.
          </p>
          <div>
            <label htmlFor="fp-email" className="block text-sm font-medium text-ink">
              Email
            </label>
            <input id="fp-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
          </div>
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className="w-full rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper disabled:opacity-60">
            {busy ? "Sending…" : "Email me a code"}
          </button>
        </form>
      )}

      {step === "code" && (
        <form onSubmit={save} className="mt-6 space-y-4">
          <p className="text-sm leading-relaxed text-text-soft">
            If <span className="font-medium text-ink">{email.trim()}</span> has an account, a code is on its way. It expires in a few
            minutes, and five wrong tries cancel it.
          </p>
          <div>
            <label htmlFor="fp-otp" className="block text-sm font-medium text-ink">
              6-digit code
            </label>
            <input
              id="fp-otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={form.otp}
              onChange={(e) => setForm((f) => ({ ...f, otp: e.target.value.replace(/\D/g, "") }))}
              className={`${inputClass} tracking-[0.3em]`}
            />
          </div>
          <div>
            <label htmlFor="fp-pass" className="block text-sm font-medium text-ink">
              New password
            </label>
            <input
              id="fp-pass"
              type="password"
              autoComplete="new-password"
              value={form.password}
              onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              className={inputClass}
            />
            <p className="mt-1 text-xs text-text-soft">At least 8 characters, with an upper-case letter, a number and a symbol.</p>
          </div>
          <div>
            <label htmlFor="fp-confirm" className="block text-sm font-medium text-ink">
              Confirm new password
            </label>
            <input
              id="fp-confirm"
              type="password"
              autoComplete="new-password"
              value={form.confirm}
              onChange={(e) => setForm((f) => ({ ...f, confirm: e.target.value }))}
              className={inputClass}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className="w-full rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper disabled:opacity-60">
            {busy ? "Saving…" : "Set new password"}
          </button>
          <button type="button" onClick={() => setStep("email")} className="w-full text-xs text-text-soft hover:text-ink">
            Use a different email, or send a new code
          </button>
        </form>
      )}

      {step === "done" && (
        <div className="mt-4">
          <p className="text-sm leading-relaxed text-text-soft">
            Your password was changed and every device that was signed in has been signed out. Sign in with the new password.
          </p>
          <button
            type="button"
            onClick={() => navigate("/login")}
            className="mt-6 w-full rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper"
          >
            Go to sign in
          </button>
        </div>
      )}

      {step !== "done" && (
        <p className="mt-8 text-sm text-text-soft">
          Remembered it?{" "}
          <Link to="/login" className="font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold">
            Sign in
          </Link>
        </p>
      )}
    </AuthLayout>
  );
}

export default ForgotPassword;
