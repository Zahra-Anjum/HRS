import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthLayout from "../components/AuthLayout.jsx";
import { EyeIcon, Spinner } from "../components/FormControls.jsx";
import { login, verifyLoginOtp, ROLE_HOME } from "../services/authService.js";

function Login() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [otp, setOtp] = useState("");
  const [status, setStatus] = useState("idle"); // idle | submitting | sent | verifying
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (!form.email.trim() || !form.password) {
      setError("Enter your email/registration number and password to continue.");
      return;
    }

    setStatus("submitting");
    login({ identifier: form.email, password: form.password })
      .then((result) => {
        // Signed in straight away (no one-time code at login) …
        if (result && !result.requiresOtp && result.user) {
          navigate(ROLE_HOME[result.user.role] || "/reports");
          return;
        }
        // … or the server still asks for a code (LOGIN_OTP=true).
        setStatus("sent");
      })
      .catch((err) => {
        setError(err.message || "Couldn't sign you in. Please try again.");
        setStatus("idle");
      });
  }

  function handleVerifyOtp(event) {
    event.preventDefault();
    setError("");
    if (otp.trim().length !== 6) {
      setError("Enter the 6-digit code sent to your email.");
      return;
    }
    setStatus("verifying");
    verifyLoginOtp({ identifier: form.email, otp: otp.trim() })
      .then(({ user }) => {
        navigate(ROLE_HOME[user.role] || "/reports");
      })
      .catch((err) => {
        setError(err.message || "That code didn't work. Please try again.");
        setStatus("sent");
      });
  }

  return (
    <AuthLayout
      eyebrow="Confidentiality"
      quote="“Complaint files are confidential — accessible only to the complainant, the assigned committee, and the Registrar reviewing that case.”"
      attribution="Privacy &amp; Security Module, HRS-UOK"
    >
      <h1 className="font-serif text-3xl text-ink sm:text-4xl">Welcome back</h1>
      <p className="mt-2 text-[15px] text-text-soft">
        Sign in securely to HRS UOK using your university email, HOD/committee
        email, or registration number.
      </p>

      {status === "sent" || status === "verifying" ? (
        <div role="status" className="mt-8 rounded-sm border border-line bg-paper-alt p-5 text-sm text-ink">
          <p className="font-medium">Check your email</p>
          <p className="mt-1 text-text-soft">
            We've sent a one-time code to {form.email || "your registered email"} to
            finish signing in.
          </p>

          <form onSubmit={handleVerifyOtp} noValidate className="mt-5 space-y-4">
            <div>
              <label htmlFor="otp" className="block text-sm font-medium text-ink">
                6-digit verification code
              </label>
              <input
                id="otp"
                name="otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                autoComplete="one-time-code"
                placeholder="123456"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm tracking-[0.3em] text-ink placeholder:tracking-normal placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
              />
            </div>

            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={status === "verifying"}
              className="flex w-full items-center justify-center gap-2 rounded-sm bg-ink px-4 py-3 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60"
            >
              {status === "verifying" && <Spinner />}
              {status === "verifying" ? "Verifying…" : "Verify & continue"}
            </button>
          </form>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
          <div>
            <label
              htmlFor="email"
              className="block text-sm font-medium text-ink"
            >
              University email or registration number
            </label>
            <input
              id="email"
              name="email"
              type="text"
              autoComplete="username"
              placeholder="you@uok.edu.pk or UOK-CS-21-045"
              value={form.email}
              onChange={handleChange}
              className="mt-1.5 w-full rounded-sm border border-line bg-white px-4 py-3 text-[15px] text-ink placeholder:text-text-soft/60 transition-colors focus:border-gold focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="password"
                className="block text-sm font-medium text-ink"
              >
                Password
              </label>
              <Link to="/forgot-password" className="text-xs text-text-soft hover:text-gold-deep">
                Forgot password?
              </Link>
            </div>
            <div className="relative mt-1.5">
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={form.password}
                onChange={handleChange}
                className="w-full rounded-sm border border-line bg-white px-3.5 py-2.5 pr-11 text-sm text-ink transition-colors focus:border-gold focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-text-soft hover:text-ink"
              >
                <EyeIcon open={showPassword} />
              </button>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={status === "submitting"}
            className="flex w-full items-center justify-center gap-2 rounded-sm bg-ink px-4 py-3 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60"
          >
            {status === "submitting" && <Spinner />}
            {status === "submitting" ? "Signing in…" : "Sign in"}
          </button>
        </form>
      )}

      <p className="mt-8 text-sm text-text-soft">
        New to HRS UOK?{" "}
        <Link to="/register" className="font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold">
          Create an account
        </Link>
      </p>
      <p className="mt-2 text-sm text-text-soft">
        Filed anonymously?{" "}
        <Link to="/follow-up" className="font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold">
          Follow up with your code
        </Link>
      </p>
      <p className="mt-3 text-xs text-text-soft/80">
        Your information is protected and handled confidentially.
      </p>
    </AuthLayout>
  );
}

export default Login;
