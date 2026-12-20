import { useEffect, useState } from "react";
import AuthLayout from "../components/AuthLayout.jsx";
import { errorText, formatDate, formatDateTime } from "../services/investigationService.js";
import { followUpLookup, followUpReply } from "../services/complaintService.js";

const inputClass =
  "mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none";

const STATUS_TEXT = {
  "Pending review": "Received — waiting for the Registrar to assign an inquiry committee.",
  "Under investigation": "An inquiry committee is investigating.",
  Overdue: "The inquiry has passed its deadline. The Registrar has been alerted.",
  Resolved: "A decision has been recorded.",
  Appealed: "An appeal against the decision is being considered.",
};

function MessageCard({ message, onReply }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  function send(event) {
    event.preventDefault();
    if (!text.trim()) return setError("Write a reply first.");
    setSending(true);
    setError("");
    onReply(message.id, text.trim())
      .then(() => setText(""))
      .catch((err) => setError(errorText(err, "Your reply couldn't be sent. Please try again.")))
      .finally(() => setSending(false));
  }

  return (
    <li className="rounded-sm border border-line bg-paper p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-[0.06em] text-gold-deep">{message.kindLabel}</p>
        <p className="text-xs text-text-soft">{formatDateTime(message.sentAt)}</p>
      </div>
      <p className="mt-1 font-medium text-ink">{message.subject}</p>
      <p className="text-xs text-text-soft">From {message.from}</p>
      <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink">{message.body}</p>
      {message.hearing && (
        <p className="mt-3 rounded-sm bg-paper-alt px-3 py-2 text-sm text-ink">
          Hearing: {message.hearing.date ? formatDateTime(message.hearing.date) : "date to be confirmed"}
          {message.hearing.location ? ` · ${message.hearing.location}` : ""}
        </p>
      )}
      {message.respondBy && <p className="mt-2 text-xs text-orange-800">Please reply by {formatDate(message.respondBy)}.</p>}

      {message.replies.length > 0 && (
        <ul className="mt-4 space-y-2 border-t border-line pt-3">
          {message.replies.map((r, i) => (
            <li key={i} className={`rounded-sm px-3 py-2 text-sm ${r.from === "complainant" ? "bg-gold-light/15" : "bg-paper-alt"}`}>
              <p className="text-xs text-text-soft">
                {r.name} · {formatDateTime(r.date)}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-ink">{r.body}</p>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={send} className="mt-4">
        <label className="block text-xs font-medium text-ink" htmlFor={`reply-${message.id}`}>
          Reply to the committee
        </label>
        <textarea
          id={`reply-${message.id}`}
          rows={3}
          maxLength={5000}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError("");
          }}
          className={inputClass}
          placeholder="Your reply stays anonymous — don't include your name unless you want the committee to know it."
        />
        {error && (
          <p role="alert" className="mt-1.5 text-xs text-red-700">
            {error}
          </p>
        )}
        <button type="submit" disabled={sending} className="mt-2 rounded-sm bg-ink px-4 py-2 text-sm font-medium text-paper disabled:opacity-60">
          {sending ? "Sending…" : "Send reply"}
        </button>
      </form>
    </li>
  );
}

/**
 * Public page for someone who filed a report anonymously: with the case ID
 * and the follow-up code shown when they filed, they can see where the case
 * stands and answer the committee — without an account.
 */
function AnonymousFollowUp() {
  const [creds, setCreds] = useState({ caseId: "", code: "" });
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "referrer";
    meta.content = "no-referrer";
    document.head.appendChild(meta);
    const previousTitle = document.title;
    document.title = "Follow up anonymously — HRS UOK";
    return () => {
      document.head.removeChild(meta);
      document.title = previousTitle;
    };
  }, []);

  function load(event) {
    event?.preventDefault();
    if (!creds.caseId.trim() || !creds.code.trim()) return setError("Enter the case reference and your follow-up code.");
    setLoading(true);
    setError("");
    followUpLookup({ caseId: creds.caseId.trim(), code: creds.code.trim() })
      .then(setData)
      .catch((err) => {
        setData(null);
        setError(errorText(err, "That didn't work. Check both and try again."));
      })
      .finally(() => setLoading(false));
  }

  function reply(messageId, body) {
    return followUpReply(messageId, { caseId: creds.caseId.trim(), code: creds.code.trim(), body }).then((updated) => {
      setData((d) => ({ ...d, messages: d.messages.map((m) => (m.id === messageId ? updated : m)) }));
    });
  }

  if (!data) {
    return (
      <AuthLayout>
        <h1 className="font-serif text-2xl text-ink">Follow up anonymously</h1>
        <p className="mt-2 text-sm leading-relaxed text-text-soft">
          Filed a report anonymously? Enter its case reference and the follow-up code you were given to see its progress and
          answer the committee. Your identity stays hidden.
        </p>
        <form onSubmit={load} className="mt-6 space-y-4">
          <div>
            <label htmlFor="fu-case" className="block text-sm font-medium text-ink">
              Case reference
            </label>
            <input
              id="fu-case"
              value={creds.caseId}
              onChange={(e) => setCreds((c) => ({ ...c, caseId: e.target.value }))}
              placeholder="HRS-2026-0131"
              autoComplete="off"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="fu-code" className="block text-sm font-medium text-ink">
              Follow-up code
            </label>
            <input
              id="fu-code"
              value={creds.code}
              onChange={(e) => setCreds((c) => ({ ...c, code: e.target.value }))}
              placeholder="XXXX-XXXX-XXXX"
              autoComplete="off"
              spellCheck={false}
              className={`${inputClass} font-mono tracking-[0.1em]`}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <button type="submit" disabled={loading} className="w-full rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper disabled:opacity-60">
            {loading ? "Checking…" : "Open my report"}
          </button>
        </form>
        <p className="mt-5 text-xs leading-relaxed text-text-soft">
          Lost the code? It can't be recovered — the university never stores it. You can file a new report, or contact the
          Registrar's office.
        </p>
      </AuthLayout>
    );
  }

  const { report, messages } = data;
  return (
    <AuthLayout>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-gold-deep">Anonymous report</p>
          <h1 className="mt-1 font-serif text-2xl text-ink">{report.caseId}</h1>
        </div>
        <button type="button" onClick={() => setData(null)} className="text-xs text-text-soft underline underline-offset-4 hover:text-ink">
          Close
        </button>
      </div>

      <div className="mt-4 rounded-sm border border-line bg-paper px-4 py-3 text-sm">
        <p className="font-medium text-ink">{report.status}</p>
        <p className="mt-0.5 text-text-soft">{STATUS_TEXT[report.status] || ""}</p>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-text-soft">
          <dt>Category</dt>
          <dd className="text-ink">{report.category}</dd>
          <dt>Filed</dt>
          <dd className="text-ink">{formatDate(report.dateFiled)}</dd>
          {report.open && (
            <>
              <dt>Inquiry due by</dt>
              <dd className="text-ink">{formatDate(report.deadline)}</dd>
            </>
          )}
          <dt>Committee</dt>
          <dd className="text-ink">{report.committeeAssigned ? "Assigned" : "Not yet assigned"}</dd>
        </dl>
        {report.outcome && <p className="mt-3 rounded-sm bg-paper-alt px-3 py-2 text-ink">{report.outcome}</p>}
      </div>

      <h2 className="mt-6 text-sm font-semibold text-ink">Messages from the committee</h2>
      {messages.length === 0 ? (
        <p className="mt-2 text-sm text-text-soft">No messages yet. Check back from time to time — you won't get an email.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {messages.map((m) => (
            <MessageCard key={m.id} message={m} onReply={reply} />
          ))}
        </ul>
      )}

      {report.timeline.length > 0 && (
        <>
          <h2 className="mt-6 text-sm font-semibold text-ink">Progress</h2>
          <ol className="mt-2 space-y-1.5 border-l border-line pl-4">
            {report.timeline.map((t, i) => (
              <li key={i} className="text-xs text-text-soft">
                <span className="text-ink">{formatDate(t.date)}</span> — {t.note}
              </li>
            ))}
          </ol>
        </>
      )}
    </AuthLayout>
  );
}

export default AnonymousFollowUp;
