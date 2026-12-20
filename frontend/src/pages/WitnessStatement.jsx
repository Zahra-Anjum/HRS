import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import AuthLayout from "../components/AuthLayout.jsx";
import { errorText, formatDate, openWitnessInvite, submitWitnessStatement } from "../services/investigationService.js";

const RELATIONS = ["Fellow student", "Faculty member", "Staff member", "Other"];
const MIN_CHARS = 30;
const MAX_CHARS = 6000;

const inputClass =
  "mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none";

/**
 * Public page a witness reaches from the link a committee member sent them.
 * No account needed: the private, single-use link is the only credential.
 */
function WitnessStatement() {
  const { token } = useParams();
  const [state, setState] = useState("loading"); // loading | open | closed | invalid | done
  const [invite, setInvite] = useState(null);
  const [problem, setProblem] = useState("");
  const [form, setForm] = useState({ name: "", relation: RELATIONS[0], contact: "", statement: "", confirm: false });
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  // Keep the secret link out of Referer headers sent to anything this page loads.
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "referrer";
    meta.content = "no-referrer";
    document.head.appendChild(meta);
    const previousTitle = document.title;
    document.title = "Witness statement — HRS UOK";
    return () => {
      document.head.removeChild(meta);
      document.title = previousTitle;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    openWitnessInvite(token)
      .then((data) => {
        if (cancelled) return;
        setInvite(data);
        setState("open");
      })
      .catch((err) => {
        if (cancelled) return;
        setProblem(errorText(err, "This witness link couldn't be opened."));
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
    if (form.statement.trim().length < MIN_CHARS) return setError(`Write your statement in at least ${MIN_CHARS} characters.`);
    if (!form.confirm) return setError("Confirm that your statement is true before sending.");

    setSending(true);
    submitWitnessStatement(token, {
      name: form.name.trim(),
      relation: form.relation,
      contact: form.contact.trim() || undefined,
      statement: form.statement.trim(),
      confirm: true,
    })
      .then(() => setState("done"))
      .catch((err) => {
        if (err.status === 410) {
          setProblem(errorText(err));
          setState("closed");
        } else {
          setError(errorText(err, "Your statement couldn't be sent. Please try again."));
        }
      })
      .finally(() => setSending(false));
  }

  if (state === "loading") {
    return (
      <AuthLayout>
        <p className="py-10 text-center text-sm text-text-soft">Opening your witness link…</p>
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
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-ink text-paper">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
            <path d="m5 13 4 4L19 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <h1 className="mt-5 font-serif text-2xl text-ink">Statement sent</h1>
        <p className="mt-3 text-sm leading-relaxed text-text-soft">
          Thank you. Your statement has gone to {invite.committee} for case {invite.caseId}. The link no longer works, so you can
          close this page. The committee may contact you if they need more detail.
        </p>
        <p className="mt-4 text-xs leading-relaxed text-text-soft">
          If anyone treats you unfairly because you gave a statement, report it. Retaliation against a witness is a separate,
          serious violation of the HEC Policy on Protection Against Harassment (Revised 2025).
        </p>
      </AuthLayout>
    );
  }

  const chars = form.statement.trim().length;

  return (
    <AuthLayout>
      <h1 className="font-serif text-2xl text-ink">Witness statement</h1>
      <p className="mt-2 text-sm leading-relaxed text-text-soft">
        {invite.committee} at {invite.institution} has asked you to describe what you saw or know about case{" "}
        <span className="font-medium text-ink">{invite.caseId}</span>.
      </p>

      {invite.note && (
        <blockquote className="mt-4 border-l-2 border-gold pl-4 text-sm leading-relaxed text-ink">
          {invite.note}
          <footer className="mt-1 text-xs text-text-soft">— {invite.requestedBy}</footer>
        </blockquote>
      )}

      <div className="mt-5 rounded-sm border border-line bg-paper-alt px-4 py-3 text-xs leading-relaxed text-text-soft">
        Your statement goes only to the inquiry committee handling this case and the Registrar's office. It is not shown to anyone
        else through this website. This link works once and expires on {formatDate(invite.expiresAt)}.
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
        <div>
          <label htmlFor="w-name" className="block text-sm font-medium text-ink">Your full name</label>
          <input id="w-name" name="name" value={form.name} onChange={handleChange} maxLength={120} autoComplete="name" className={inputClass} />
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="w-relation" className="block text-sm font-medium text-ink">You are a</label>
            <select id="w-relation" name="relation" value={form.relation} onChange={handleChange} className={inputClass}>
              {RELATIONS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="w-contact" className="block text-sm font-medium text-ink">
              Phone or email <span className="font-normal text-text-soft">(optional)</span>
            </label>
            <input
              id="w-contact"
              name="contact"
              value={form.contact}
              onChange={handleChange}
              maxLength={120}
              placeholder="So the committee can follow up"
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <label htmlFor="w-statement" className="block text-sm font-medium text-ink">What did you see or hear?</label>
          <textarea
            id="w-statement"
            name="statement"
            rows={8}
            value={form.statement}
            onChange={handleChange}
            maxLength={MAX_CHARS}
            placeholder="Describe what happened in your own words: when and where, who was there, and what was said or done. Stick to what you saw or heard yourself."
            className={`${inputClass} resize-y`}
          />
          <p className={`mt-1.5 text-xs ${chars > 0 && chars < MIN_CHARS ? "text-gold-deep" : "text-text-soft"}`}>
            {chars} characters (minimum {MIN_CHARS})
          </p>
        </div>

        <label className="flex items-start gap-2.5 text-sm text-ink">
          <input
            type="checkbox"
            name="confirm"
            checked={form.confirm}
            onChange={handleChange}
            className="mt-0.5 h-4 w-4 rounded-sm border-line text-ink focus:ring-gold"
          />
          I confirm this statement is true to the best of my knowledge.
        </label>

        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={sending}
          className="w-full rounded-sm bg-ink px-4 py-3 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60"
        >
          {sending ? "Sending…" : "Send statement"}
        </button>
        <p className="text-center text-xs text-text-soft">You can only send one statement with this link.</p>
      </form>
    </AuthLayout>
  );
}

export default WitnessStatement;
