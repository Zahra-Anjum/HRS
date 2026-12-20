import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { errorText, formatDate, formatDateTime, markMessageRead, replyToMessage } from "../services/investigationService.js";
import { announceMessagesUpdated as announce, useMyMessages } from "../services/useMyMessages.js";

/** One message from the inquiry committee, as the complainant sees it. */
export function ComplainantMessage({ message, onUpdated, showCaseLink = false, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  // Opening an unread message marks it read (and tells the committee it was seen).
  useEffect(() => {
    if (open && message.unread) {
      markMessageRead(message.id)
        .then((updated) => {
          onUpdated(updated);
          announce();
        })
        .catch(() => {});
    }
  }, [open, message.unread, message.id, onUpdated]);

  function sendReply(event) {
    event.preventDefault();
    if (!reply.trim()) return;
    setBusy(true);
    replyToMessage(message.id, reply.trim())
      .then((data) => {
        setReply("");
        setSent(true);
        setTimeout(() => setSent(false), 3000);
        if (data?.message) onUpdated(data.message);
        announce();
      })
      .catch((err) => setError(errorText(err)))
      .finally(() => setBusy(false));
  }

  return (
    <li className={`rounded-sm border bg-paper ${message.unread ? "border-gold" : "border-line"}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-start justify-between gap-4 px-5 py-4 text-left"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {message.unread && <span className="h-2 w-2 shrink-0 rounded-full bg-gold" aria-label="Unread" />}
            <span className="text-xs font-medium text-gold-deep">{message.kindLabel}</span>
            {showCaseLink && <span className="text-xs text-text-soft">Case {message.caseId}</span>}
          </div>
          <p className={`mt-1 text-sm text-ink ${message.unread ? "font-semibold" : "font-medium"}`}>{message.subject}</p>
          <p className="mt-0.5 text-xs text-text-soft">From {message.from}</p>
        </div>
        <span className="shrink-0 text-xs text-text-soft">{formatDate(message.sentAt)}</span>
      </button>

      {open && (
        <div className="border-t border-line px-5 py-4">
          <p className="text-xs text-text-soft">{formatDateTime(message.sentAt)}</p>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink">{message.body}</p>

          {message.hearing && (
            <div className="mt-4 rounded-sm border border-line bg-paper-alt px-4 py-3 text-sm">
              <p className="font-medium text-ink">Hearing</p>
              <p className="mt-0.5 text-ink">
                {message.hearing.date ? formatDateTime(message.hearing.date) : "Date to be confirmed"}
                {message.hearing.location ? ` — ${message.hearing.location}` : ""}
              </p>
              <p className="mt-1 text-xs text-text-soft">
                You may ask to attend remotely or bring a support person. Reply here if you need either.
              </p>
            </div>
          )}
          {message.respondBy && (
            <p className="mt-3 text-xs font-medium text-ink">Please reply by {formatDate(message.respondBy)}.</p>
          )}

          {message.replies.length > 0 && (
            <ul className="mt-4 space-y-3 border-l-2 border-line pl-4">
              {message.replies.map((r, i) => (
                <li key={i} className="text-sm">
                  <p className="text-xs text-text-soft">
                    {r.name} · {formatDateTime(r.date)}
                  </p>
                  <p className="whitespace-pre-line text-ink">{r.body}</p>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={sendReply} className="mt-4">
            <label htmlFor={`my-reply-${message.id}`} className="block text-sm font-medium text-ink">
              Reply to the committee
            </label>
            <textarea
              id={`my-reply-${message.id}`}
              rows={3}
              value={reply}
              onChange={(e) => {
                setReply(e.target.value);
                setError("");
              }}
              maxLength={4000}
              placeholder="Your reply goes only to the inquiry committee and the Registrar."
              className="mt-1.5 w-full resize-none rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
            />
            {error && <p role="alert" className="mt-1.5 text-xs text-red-700">{error}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={busy || !reply.trim()}
                className="rounded-sm bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60"
              >
                {busy ? "Sending…" : "Send reply"}
              </button>
              {sent && <p role="status" className="text-xs font-medium text-gold-deep">✓ Reply sent to the committee.</p>}
              {showCaseLink && (
                <Link to={`/reports/${message.caseId}`} className="ml-auto text-xs text-text-soft underline underline-offset-4 hover:text-ink">
                  View case {message.caseId}
                </Link>
              )}
            </div>
          </form>
        </div>
      )}
    </li>
  );
}

/** "Messages from the committee" card on the complainant's report page. */
function CaseMessagesPanel({ caseId }) {
  const { messages, error, replaceOne } = useMyMessages(caseId);
  if (error || !messages) return null; // stay quiet; the rest of the page still works
  const unread = messages.filter((m) => m.unread).length;

  return (
    <div className="rounded-sm border border-line bg-paper p-5">
      <h2 className="font-serif text-lg text-ink">
        Messages from the committee
        {unread > 0 && <span className="ml-2 rounded-full bg-gold px-2 py-0.5 align-middle text-xs font-medium text-paper">{unread} new</span>}
      </h2>
      {messages.length === 0 ? (
        <p className="mt-1 text-xs leading-relaxed text-text-soft">
          If the inquiry committee needs more information or schedules a hearing, their message will appear here and under
          Messages. You'll also get an email telling you to sign in.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {messages.map((m, i) => (
            <ComplainantMessage key={m.id} message={m} onUpdated={replaceOne} defaultOpen={i === 0 && m.unread} />
          ))}
        </ul>
      )}
    </div>
  );
}

export default CaseMessagesPanel;
