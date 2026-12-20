import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import AuthLayout from "../components/AuthLayout.jsx";
import { errorText, formatDate, openRespondentNotice, submitRespondentDefence } from "../services/investigationService.js";

const MIN_CHARS = 30;
const MAX_CHARS = 10000;
const inputClass =
  "mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none";

/**
 * Public page the respondent reaches from the private link the inquiry
 * committee sent: the statement of charges and a form for the written
 * defence (HEC Policy (Revised 2025) §8.4). No account is needed.
 */
function RespondentDefence() {
  const { token } = useParams();
  const [state, setState] = useState("loading"); // loading | open | closed | invalid | done
  const [notice, setNotice] = useState(null);
  const [problem, setProblem] = useState("");
  const [form, setForm] = useState({ name: "", defence: "", confirm: false });
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [late, setLate] = useState(false);

  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "referrer";
    meta.content = "no-referrer";
    document.head.appendChild(meta);
    const previousTitle = document.title;
    document.title = "Statement of charges — HRS UOK";
    return () => {
      document.head.removeChild(meta);
      document.title = previousTitle;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    openRespondentNotice(token)
      .then((data) => {
        if (cancelled) return;
        setNotice(data);
        setState("open");
      })
      .catch((err) => {
        if (cancelled) return;
        setProblem(errorText(err, "This link couldn't be opened."));
        setState(err.status === 410 ? "closed" : "invalid");
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  function handleChange(event) {
    const { name, value, type, checked } = event.target;
    setForm((f) => ({ ...f, [name]: type === "checkbox" ? checked : value }));
    setError("");
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (form.name.trim().length < 2) return setError("Enter your full name.");
    if (form.defence.trim().length < MIN_CHARS) return setError(`Write your defence in at least ${MIN_CHARS} characters.`);
    if (!form.confirm) return setError("Confirm that your statement is true before sending.");
    setSending(true);
    submitRespondentDefence(token, { name: form.name.trim(), defence: form.defence.trim(), confirm: true })
      .then((data) => {
        setLate(Boolean(data?.late));
        setState("done");
      })
      .catch((err) => {
        if (err.status === 410) {
          setProblem(errorText(err));
          setState("closed");
        } else setError(errorText(err, "Your defence couldn't be sent. Please try again."));
      })
      .finally(() => setSending(false));
  }

  if (state === "loading") {
    return (
      <AuthLayout>
        <p className="py-10 text-center text-sm text-text-soft">Opening…</p>
      </AuthLayout>
    );
  }
  if (state === "invalid" || state === "closed") {
    return (
      <AuthLayout>
        <h1 className="font-serif text-2xl text-ink">{state === "closed" ? "This link can't be used" : "Link not recognised"}</h1>
        <p className="mt-3 text-sm leading-relaxed text-text-soft">{problem}</p>
      </AuthLayout>
    );
  }
  if (state === "done") {
    return (
      <AuthLayout>
        <h1 className="font-serif text-2xl text-ink">Defence sent</h1>
        <p className="mt-3 text-sm leading-relaxed text-text-soft">
          Your written defence has gone to {notice.committee} for inquiry {notice.caseId}
          {late ? ". It arrived after the deadline, which the committee will note" : ""}. The committee may call you to a hearing,
          where you may be accompanied and may question witnesses. This link no longer works.
        </p>
      </AuthLayout>
    );
  }

  const chars = form.defence.trim().length;
  return (
    <AuthLayout>
      <h1 className="font-serif text-2xl text-ink">Statement of charges</h1>
      <p className="mt-2 text-sm leading-relaxed text-text-soft">
        {notice.committee} at {notice.institution} is inquiring into a complaint (reference{" "}
        <span className="font-medium text-ink">{notice.caseId}</span>) and has issued the following charges to you on{" "}
        {formatDate(notice.issuedAt)}.
      </p>

      <blockquote className="mt-4 whitespace-pre-line border-l-2 border-gold pl-4 text-sm leading-relaxed text-ink">{notice.charges}</blockquote>

      <div className={`mt-5 rounded-sm border px-4 py-3 text-xs leading-relaxed ${notice.overdue ? "border-orange-200 bg-orange-50 text-orange-900" : "border-line bg-paper-alt text-text-soft"}`}>
        {notice.overdue
          ? `The deadline for your written defence was ${formatDate(notice.defenceDueAt)}. You may still send it now; the committee will note that it was late and may already have proceeded without it.`
          : `Send your written defence by ${formatDate(notice.defenceDueAt)}. If none is received, the inquiry may proceed without it (HEC Policy §8.4).`}{" "}
        Your defence goes only to the inquiry committee and the Registrar's office. The inquiry is confidential, and any reprisal
        against the complainant or witnesses is a separate violation.
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
        <div>
          <label htmlFor="r-name" className="block text-sm font-medium text-ink">Your full name</label>
          <input id="r-name" name="name" value={form.name} onChange={handleChange} maxLength={120} autoComplete="name" className={inputClass} />
        </div>
        <div>
          <label htmlFor="r-defence" className="block text-sm font-medium text-ink">Your written defence</label>
          <textarea
            id="r-defence"
            name="defence"
            rows={10}
            value={form.defence}
            onChange={handleChange}
            maxLength={MAX_CHARS}
            placeholder="Respond to each charge: what happened from your side, when and where, and anyone who can confirm your account."
            className={`${inputClass} resize-y`}
          />
          <p className={`mt-1.5 text-xs ${chars > 0 && chars < MIN_CHARS ? "text-gold-deep" : "text-text-soft"}`}>
            {chars} characters (minimum {MIN_CHARS})
          </p>
        </div>
        <label className="flex items-start gap-2.5 text-sm text-ink">
          <input type="checkbox" name="confirm" checked={form.confirm} onChange={handleChange} className="mt-0.5 h-4 w-4 rounded-sm border-line text-ink focus:ring-gold" />
          I confirm this statement is true to the best of my knowledge.
        </label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button
          type="submit"
          disabled={sending}
          className="w-full rounded-sm bg-ink px-4 py-3 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60"
        >
          {sending ? "Sending…" : "Send written defence"}
        </button>
        <p className="text-center text-xs text-text-soft">You can send your defence once with this link.</p>
      </form>
    </AuthLayout>
  );
}

export default RespondentDefence;
