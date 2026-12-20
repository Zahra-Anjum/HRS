import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthLayout from "../components/AuthLayout.jsx";
import { EyeIcon, Spinner } from "../components/FormControls.jsx";
import { registerStart, verifyRegistrationOtp, checkAdminExists, ROLE_HOME } from "../services/authService.js";
import { DEPARTMENTS } from "../data/constants.js";

const PASSWORD_RULE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}$/;
const REG_NUMBER_RULE = /^[A-Za-z0-9](?:[A-Za-z0-9\-/]){3,19}$/;

const ROLES = {
  student: {
    label: "Student",
    identifierField: "regNumber",
    identifierLabel: "Registration number",
    identifierPlaceholder: "e.g. UOK-CS-21-045",
    identifierHelp: "As printed on your student card or admission letter.",
    validate: (value) =>
      REG_NUMBER_RULE.test(value.trim())
        ? null
        : "Enter a valid registration number (letters, numbers, and dashes, at least 4 characters).",
  },
  faculty: {
    label: "Faculty / Teacher",
    identifierField: "email",
    identifierLabel: "Faculty email",
    identifierPlaceholder: "you@uok.edu.pk",
    identifierHelp: "Use the email address issued to you by the university.",
    domainRule: /^[^\s@]+@uok\.edu\.pk$/i,
    domainError: "Use your university-issued faculty email (name@uok.edu.pk).",
  },
  hod: {
    label: "Head of Department",
    identifierField: "email",
    identifierLabel: "HOD email",
    identifierPlaceholder: "you@hod.uok.edu.pk",
    identifierHelp: "Use the official HOD email issued for your department.",
    domainRule: /^[^\s@]+@hod\.uok\.edu\.pk$/i,
    domainError: "Use your official HOD email (name@hod.uok.edu.pk).",
  },
  committee: {
    label: "Committee member",
    identifierField: "email",
    identifierLabel: "Committee email",
    identifierPlaceholder: "you@committee.uok.edu.pk",
    identifierHelp: "Use the official email issued to inquiry committee members.",
    domainRule: /^[^\s@]+@committee\.uok\.edu\.pk$/i,
    domainError: "Use your official committee email (name@committee.uok.edu.pk).",
  },
  admin: {
    label: "Registrar (first-time setup)",
    identifierField: "email",
    identifierLabel: "Registrar email",
    identifierPlaceholder: "registrar@uok.edu.pk",
    identifierHelp: "Creates the Registrar's account, which administers HRS-UOK. This option disappears once a Registrar account exists.",
    domainRule: /^[^\s@]+@uok\.edu\.pk$/i,
    domainError: "Use an official @uok.edu.pk email for the Registrar account.",
  },
};

/** Simple 0–4 strength score used only for the visual meter/hint. */
function passwordStrength(value) {
  let score = 0;
  if (value.length >= 8) score++;
  if (/[A-Z]/.test(value)) score++;
  if (/\d/.test(value)) score++;
  if (/[^A-Za-z0-9]/.test(value)) score++;
  return score;
}

const STRENGTH_LABEL = ["Too short", "Weak", "Fair", "Good", "Strong"];
const STRENGTH_COLOR = ["bg-line", "bg-red-400", "bg-amber-400", "bg-gold", "bg-gold-deep"];

function Register() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: "",
    email: "",
    regNumber: "",
    personalEmail: "",
    role: "student",
    department: DEPARTMENTS[0],
    password: "",
    confirm: "",
    agree: false,
  });
  const [otp, setOtp] = useState("");
  const [pendingIdentifier, setPendingIdentifier] = useState("");
  const [status, setStatus] = useState("idle"); // idle | submitting | sent | verifying
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [adminSlotOpen, setAdminSlotOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    checkAdminExists()
      .then((exists) => {
        if (!cancelled) setAdminSlotOpen(!exists);
      })
      .catch(() => {
        // If we can't reach the backend yet, just don't offer the Registrar
        // option rather than blocking registration entirely.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleRoles = useMemo(() => {
    const entries = Object.entries(ROLES).filter(([key]) => key !== "admin" || adminSlotOpen);
    return Object.fromEntries(entries);
  }, [adminSlotOpen]);

  const roleConfig = ROLES[form.role];
  const identifierValue = form[roleConfig.identifierField];
  const strength = useMemo(() => passwordStrength(form.password), [form.password]);

  function handleChange(event) {
    const { name, value, type, checked } = event.target;
    setForm((prev) => ({ ...prev, [name]: type === "checkbox" ? checked : value }));
    setError("");
  }

  function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (!form.name.trim() || !identifierValue.trim() || !form.password) {
      setError(`Fill in your name, ${roleConfig.identifierLabel.toLowerCase()}, and a password.`);
      return;
    }

    // Every other role's identifier already IS a real email; a Student's
    // isn't (it's a registration number), so a verification code has
    // nowhere real to go unless we collect one separately here.
    if (form.role === "student") {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.personalEmail.trim())) {
        setError("Enter a valid email address to receive your verification code.");
        return;
      }
    }

    if (form.role !== "admin" && !form.department) {
      setError("Select your department.");
      return;
    }

    if (roleConfig.validate) {
      const validationError = roleConfig.validate(identifierValue);
      if (validationError) {
        setError(validationError);
        return;
      }
    } else if (roleConfig.domainRule && !roleConfig.domainRule.test(identifierValue.trim())) {
      setError(roleConfig.domainError);
      return;
    }

    if (!PASSWORD_RULE.test(form.password)) {
      setError(
        "Password needs at least 8 characters, including one uppercase letter, one number, and one symbol."
      );
      return;
    }
    if (form.password !== form.confirm) {
      setError("Passwords don't match.");
      return;
    }
    if (!form.agree) {
      setError("You'll need to acknowledge the harassment policy to continue.");
      return;
    }

    setStatus("submitting");
    registerStart({
      name: form.name,
      role: form.role,
      email: form.role === "student" ? form.personalEmail.trim() : undefined,
      [roleConfig.identifierField]: identifierValue,
      password: form.password,
      ...(form.role !== "admin" ? { department: form.department } : {}),
    })
      .then(({ identifier }) => {
        setPendingIdentifier(identifier);
        setStatus("sent");
      })
      .catch((err) => {
        setError(err.message || "Couldn't start registration. Please try again.");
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
    verifyRegistrationOtp({ identifier: pendingIdentifier, otp: otp.trim() })
      .then(({ user }) => {
        navigate(ROLE_HOME[user.role] || "/reports", { replace: true });
      })
      .catch((err) => {
        setError(err.message || "That code didn't work. Please try again.");
        setStatus("sent");
      });
  }

  return (
    <AuthLayout
      eyebrow="HEC Policy on Protection Against Harassment (Revised 2025)"
      quote="&ldquo;Any member of the university may file a complaint &mdash; anonymously, if that is what feels safe.&rdquo;"
      attribution="HEC Policy Compliance Mapping, HRS-UOK"
    >
      <h1 className="font-serif text-3xl text-ink sm:text-4xl">Create your secure account</h1>
      <p className="mt-2 text-[15px] text-text-soft">
        Register with your university details to access the HRS-UOK reporting
        system.
      </p>

      {status === "sent" || status === "verifying" ? (
        <div role="status" className="mt-8 rounded-sm border border-line bg-paper-alt p-5 text-sm text-ink">
          <p className="font-medium">Check your email</p>
          <p className="mt-1 text-text-soft">
            We've sent a one-time code to {pendingIdentifier || "the address you provided"} to finish creating your account.
          </p>

          <form onSubmit={handleVerifyOtp} noValidate className="mt-5 space-y-4">
            <div>
              <label htmlFor="reg-otp" className="block text-sm font-medium text-ink">
                6-digit verification code
              </label>
              <input
                id="reg-otp"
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
              {status === "verifying" ? "Verifying…" : "Verify & create account"}
            </button>

            <button
              type="button"
              onClick={() => {
                setStatus("idle");
                setOtp("");
                setError("");
              }}
              className="w-full text-center text-xs text-text-soft underline decoration-line underline-offset-4 hover:text-ink"
            >
              Wrong details? Go back and edit them
            </button>
          </form>
        </div>
      ) : (
      <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
        <div>
          <label htmlFor="name" className="block text-sm font-medium text-ink">
            Full name
          </label>
          <input
            id="name"
            name="name"
            type="text"
            autoComplete="name"
            value={form.name}
            onChange={handleChange}
            className="mt-1.5 w-full rounded-sm border border-line bg-white px-4 py-3 text-[15px] text-ink transition-colors focus:border-gold focus:outline-none"
          />
        </div>

        <div>
          <span className="block text-sm font-medium text-ink">I am a</span>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Object.entries(visibleRoles).map(([value, option]) => (
              <label
                key={value}
                className={`flex min-h-[52px] cursor-pointer items-center justify-center rounded-sm border px-3 py-2.5 text-center text-sm leading-tight transition-colors ${
                  form.role === value
                    ? "border-ink bg-ink text-paper"
                    : "border-line text-text-soft hover:border-ink/40"
                } ${value === "admin" ? "col-span-2 sm:col-span-4" : ""}`}
              >
                <input
                  type="radio"
                  name="role"
                  value={value}
                  checked={form.role === value}
                  onChange={handleChange}
                  className="sr-only"
                />
                {option.label}
              </label>
            ))}
          </div>
          {adminSlotOpen && (
            <p className="mt-2 text-xs text-gold-deep">
              No Registrar account exists yet — the first person to register as
              Registrar runs HRS UOK (committees, cases, users and settings).
            </p>
          )}
        </div>

        <div>
          <label htmlFor="identifier" className="block text-sm font-medium text-ink">
            {roleConfig.identifierLabel}
          </label>
          <input
            id="identifier"
            name={roleConfig.identifierField}
            type={roleConfig.identifierField === "email" ? "email" : "text"}
            autoComplete={roleConfig.identifierField === "email" ? "email" : "off"}
            placeholder={roleConfig.identifierPlaceholder}
            value={identifierValue}
            onChange={handleChange}
            className="mt-1.5 w-full rounded-sm border border-line bg-white px-4 py-3 text-[15px] text-ink placeholder:text-text-soft/60 transition-colors focus:border-gold focus:outline-none"
          />
          <p className="mt-1.5 text-xs text-text-soft">{roleConfig.identifierHelp}</p>
        </div>

        {form.role === "student" && (
          <div>
            <label htmlFor="personalEmail" className="block text-sm font-medium text-ink">
              Email (for verification codes)
            </label>
            <input
              id="personalEmail"
              name="personalEmail"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={form.personalEmail}
              onChange={handleChange}
              className="mt-1.5 w-full rounded-sm border border-line bg-white px-4 py-3 text-[15px] text-ink placeholder:text-text-soft/60 transition-colors focus:border-gold focus:outline-none"
            />
            <p className="mt-1.5 text-xs text-text-soft">
              A registration number can't receive email, so we'll send your one-time verification code here instead.
            </p>
          </div>
        )}

        {form.role !== "admin" && (
          <div>
            <label htmlFor="department" className="block text-sm font-medium text-ink">
              Department
            </label>
            <select
              id="department"
              name="department"
              value={form.department}
              onChange={handleChange}
              className="mt-1.5 w-full rounded-sm border border-line bg-white px-4 py-3 text-[15px] text-ink transition-colors focus:border-gold focus:outline-none"
            >
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-text-soft">
              {form.role === "hod"
                ? "The department you head — this is what scopes your dashboard to your own department's cases."
                : "Your home department at the university."}
            </p>
          </div>
        )}

        <div>
          <label htmlFor="password" className="block text-sm font-medium text-ink">
            Password
          </label>
          <div className="relative mt-1.5">
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              value={form.password}
              onChange={handleChange}
              className="w-full rounded-sm border border-line bg-white px-4 py-3 pr-11 text-[15px] text-ink transition-colors focus:border-gold focus:outline-none"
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

          {form.password && (
            <div className="mt-2" aria-hidden="true">
              <div className="flex gap-1">
                {[0, 1, 2, 3].map((i) => (
                  <span
                    key={i}
                    className={`h-1 flex-1 rounded-full transition-colors ${
                      i < strength ? STRENGTH_COLOR[strength] : "bg-line"
                    }`}
                  />
                ))}
              </div>
              <p className="mt-1 text-xs text-text-soft">{STRENGTH_LABEL[strength]}</p>
            </div>
          )}

          <p className="mt-1.5 text-xs text-text-soft">
            At least 8 characters, with one uppercase letter, one number,
            and one symbol.
          </p>
        </div>

        <div>
          <label htmlFor="confirm" className="block text-sm font-medium text-ink">
            Confirm password
          </label>
          <div className="relative mt-1.5">
            <input
              id="confirm"
              name="confirm"
              type={showConfirm ? "text" : "password"}
              autoComplete="new-password"
              value={form.confirm}
              onChange={handleChange}
              className="w-full rounded-sm border border-line bg-white px-4 py-3 pr-11 text-[15px] text-ink transition-colors focus:border-gold focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowConfirm((v) => !v)}
              aria-label={showConfirm ? "Hide password" : "Show password"}
              aria-pressed={showConfirm}
              className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-text-soft hover:text-ink"
            >
              <EyeIcon open={showConfirm} />
            </button>
          </div>
        </div>

        <label className="flex items-start gap-2.5 text-xs leading-relaxed text-text-soft">
          <input
            type="checkbox"
            name="agree"
            checked={form.agree}
            onChange={handleChange}
            className="mt-0.5 h-4 w-4 rounded-sm border-line text-ink focus:ring-gold"
          />
          I've read the harassment policy and understand how my report
          will be handled, including the option to report anonymously.
        </label>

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
          {status === "submitting" ? "Sending code…" : "Send verification code"}
        </button>
      </form>
      )}

      <p className="mt-8 text-sm text-text-soft">
        Already registered?{" "}
        <Link to="/login" className="font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold">
          Log in
        </Link>
      </p>
      <p className="mt-3 text-xs text-text-soft/80">
        Your information is protected and handled confidentially.
      </p>
    </AuthLayout>
  );
}

export default Register;
