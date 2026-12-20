import { useCallback, useEffect, useState } from "react";
import {
  MESSAGE_KIND_OPTIONS,
  copyText,
  createWitnessLink,
  errorText,
  forwardHeldMessage,
  formatDate,
  formatDateTime,
  getCaseMessages,
  getWitnessLinks,
  getRespondentNotices,
  issueRespondentNotice,
  revokeRespondentNotice,
  markCaseMessagesRead,
  replyToMessage,
  revokeWitnessLink,
  sendCaseMessage,
  witnessUrl,
} from "../services/investigationService.js";

/**
 * Investigation tools for one case.
 *  - mode="committee": message the complainant, create/withdraw witness links.
 *  - mode="admin":     oversight — read everything, forward held messages, reply.
 */

const inputClass =
  "mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none";
const labelClass = "block text-sm font-medium text-ink";
const primaryBtn =
  "rounded-sm bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60";
const ghostBtn =
  "rounded-sm border border-line px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-ink disabled:opacity-60";

const LINK_STATE = {
  active: { label: "Not opened yet", classes: "bg-paper-alt text-text-soft border border-line" },
  opened: { label: "Opened", classes: "bg-gold-light/25 text-ink" },
  submitted: { label: "Statement received", classes: "bg-ink text-paper" },
  revoked: { label: "Withdrawn", classes: "bg-paper-alt text-text-soft border border-line" },
  expired: { label: "Expired", classes: "bg-paper-alt text-text-soft border border-line" },
};

function Chip({ classes, children }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium ${classes}`}>{children}</span>;
}

// ---------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------

function RecipientNote({ recipient, mode }) {
  if (!recipient) return null;
  if (!recipient.available) {
    return (
      <p className="rounded-sm border border-line bg-paper-alt px-4 py-3 text-xs leading-relaxed text-text-soft">
        {recipient.reason}
        {recipient.anonymous && mode === "committee" ? " Witness links still work for this case." : ""}
      </p>
    );
  }
  if (recipient.anonymous) {
    return (
      <p className="rounded-sm border border-gold/40 bg-gold-light/15 px-4 py-3 text-xs leading-relaxed text-ink">
        {recipient.note ||
          "Filed anonymously. The complainant reads messages on the follow-up page with their case ID and code — they get no email."}
      </p>
    );
  }
  if (!recipient.directContactAllowed) {
    return (
      <p className="rounded-sm border border-gold/40 bg-gold-light/15 px-4 py-3 text-xs leading-relaxed text-ink">
        {recipient.name} asked that all communication go through the Registrar.
        {mode === "committee"
          ? " Messages you send here are held until the Registrar forwards them, and you can't reply on a thread directly."
          : " Committee messages for this case wait here until you forward them."}
      </p>
    );
  }
  return (
    <p className="text-xs leading-relaxed text-text-soft">
      Messages go to <span className="font-medium text-ink">{recipient.name}</span>, who filed this report. They're notified in the
      portal and by email. The email doesn't include the message text.
    </p>
  );
}

function MessageComposer({ caseId, onSent }) {
  const [form, setForm] = useState({ kind: "info_request", subject: "", body: "", hearingDate: "", hearingLocation: "", respondBy: "" });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const set = (name) => (e) => {
    setForm((f) => ({ ...f, [name]: e.target.value }));
    setError("");
  };

  function handleSubmit(event) {
    event.preventDefault();
    if (form.subject.trim().length < 3 || form.body.trim().length < 10) {
      setError("Add a subject and a message of at least 10 characters.");
      return;
    }
    setSending(true);
    const payload = { kind: form.kind, subject: form.subject.trim(), body: form.body.trim() };
    if (form.kind === "hearing_notice") {
      if (form.hearingDate) payload.hearingDate = new Date(form.hearingDate).toISOString();
      if (form.hearingLocation.trim()) payload.hearingLocation = form.hearingLocation.trim();
    }
    if (form.respondBy) payload.respondBy = form.respondBy;

    sendCaseMessage(caseId, payload)
      .then((data) => {
        const held = data?.message?.delivery === "held_for_admin";
        setNotice(held ? "Saved. The Registrar will forward it to the complainant." : "Message sent to the complainant.");
        setForm({ kind: form.kind, subject: "", body: "", hearingDate: "", hearingLocation: "", respondBy: "" });
        setTimeout(() => setNotice(""), 4000);
        onSent();
      })
      .catch((err) => setError(errorText(err)))
      .finally(() => setSending(false));
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`msg-kind-${caseId}`} className={labelClass}>Type</label>
          <select id={`msg-kind-${caseId}`} value={form.kind} onChange={set("kind")} className={inputClass}>
            {MESSAGE_KIND_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`msg-respond-${caseId}`} className={labelClass}>
            Reply by <span className="font-normal text-text-soft">(optional)</span>
          </label>
          <input id={`msg-respond-${caseId}`} type="date" value={form.respondBy} onChange={set("respondBy")} className={inputClass} />
        </div>
      </div>

      {form.kind === "hearing_notice" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`msg-hdate-${caseId}`} className={labelClass}>Hearing date and time</label>
            <input id={`msg-hdate-${caseId}`} type="datetime-local" value={form.hearingDate} onChange={set("hearingDate")} className={inputClass} />
          </div>
          <div>
            <label htmlFor={`msg-hloc-${caseId}`} className={labelClass}>Place</label>
            <input
              id={`msg-hloc-${caseId}`}
              value={form.hearingLocation}
              onChange={set("hearingLocation")}
              placeholder="e.g. Committee room, Admin block"
              className={inputClass}
            />
          </div>
        </div>
      )}

      <div>
        <label htmlFor={`msg-subject-${caseId}`} className={labelClass}>Subject</label>
        <input
          id={`msg-subject-${caseId}`}
          value={form.subject}
          onChange={set("subject")}
          maxLength={150}
          placeholder="e.g. Please confirm the date of the incident"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor={`msg-body-${caseId}`} className={labelClass}>Message</label>
        <textarea
          id={`msg-body-${caseId}`}
          rows={4}
          value={form.body}
          onChange={set("body")}
          maxLength={4000}
          placeholder="Write to the complainant. Keep it factual — this message is part of the case record."
          className={`${inputClass} resize-none`}
        />
      </div>

      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={sending} className={primaryBtn}>
          {sending ? "Sending…" : "Send message"}
        </button>
        {notice && <p role="status" className="text-xs font-medium text-gold-deep">✓ {notice}</p>}
      </div>
    </form>
  );
}

function ReplyBox({ messageId, onReplied }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function submit(event) {
    event.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    replyToMessage(messageId, text.trim())
      .then(() => {
        setText("");
        onReplied();
      })
      .catch((err) => setError(errorText(err)))
      .finally(() => setBusy(false));
  }

  return (
    <form onSubmit={submit} className="mt-3">
      <label htmlFor={`reply-${messageId}`} className="sr-only">Reply</label>
      <textarea
        id={`reply-${messageId}`}
        rows={2}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError("");
        }}
        placeholder="Write a reply…"
        className={`${inputClass} resize-none`}
      />
      {error && <p role="alert" className="mt-1.5 text-xs text-red-700">{error}</p>}
      <button type="submit" disabled={busy || !text.trim()} className={`${ghostBtn} mt-2`}>
        {busy ? "Sending…" : "Send reply"}
      </button>
    </form>
  );
}

function MessageItem({ caseId, message, mode, recipient, onChanged }) {
  const [forwarding, setForwarding] = useState(false);
  const [error, setError] = useState("");
  const held = message.delivery === "held_for_admin";
  const committeeCanReply = mode === "committee" && !held && recipient?.available && recipient?.directContactAllowed;
  const adminCanReply = mode === "admin" && !held;

  function forward() {
    setForwarding(true);
    forwardHeldMessage(caseId, message.id)
      .then(onChanged)
      .catch((err) => setError(errorText(err)))
      .finally(() => setForwarding(false));
  }

  return (
    <li className={`rounded-sm border bg-white p-4 ${message.unreadByCommittee ? "border-gold" : "border-line"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-medium text-gold-deep">{message.kindLabel}</span>
        {held ? (
          <Chip classes="bg-gold-light/25 text-ink">Waiting for the Registrar to forward</Chip>
        ) : message.seenAt ? (
          <Chip classes="bg-paper-alt text-text-soft border border-line">Seen {formatDate(message.seenAt)}</Chip>
        ) : (
          <Chip classes="bg-paper-alt text-text-soft border border-line">Delivered, not yet read</Chip>
        )}
        {message.unreadByCommittee && <Chip classes="bg-gold text-paper">New reply</Chip>}
      </div>
      <p className="mt-1.5 font-medium text-ink">{message.subject}</p>
      <p className="text-xs text-text-soft">
        {message.senderName} · {formatDateTime(message.createdAt)}
        {message.forwardedByName ? ` · forwarded by ${message.forwardedByName}` : ""}
      </p>
      <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink">{message.body}</p>
      {message.hearing && (
        <p className="mt-2 text-xs text-ink">
          Hearing: {message.hearing.date ? formatDateTime(message.hearing.date) : "date to be confirmed"}
          {message.hearing.location ? `, ${message.hearing.location}` : ""}
        </p>
      )}
      {message.respondBy && <p className="mt-1 text-xs text-text-soft">Reply requested by {formatDate(message.respondBy)}</p>}

      {message.replies.length > 0 && (
        <ul className="mt-3 space-y-2 border-l-2 border-line pl-3">
          {message.replies.map((r, i) => (
            <li key={i} className="text-sm">
              <p className="text-xs text-text-soft">
                {r.from === "complainant" ? `Complainant (${r.name})` : r.from === "admin" ? `Registrar (${r.name})` : r.name} · {formatDateTime(r.date)}
              </p>
              <p className="whitespace-pre-line text-ink">{r.body}</p>
            </li>
          ))}
        </ul>
      )}

      {mode === "admin" && held && (
        <div className="mt-3">
          <button type="button" onClick={forward} disabled={forwarding} className={primaryBtn}>
            {forwarding ? "Forwarding…" : "Forward to complainant"}
          </button>
          <p className="mt-1.5 text-xs text-text-soft">It will appear as sent by the Registrar's office on behalf of the committee.</p>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
      {(committeeCanReply || adminCanReply) && <ReplyBox messageId={message.id} onReplied={onChanged} />}
    </li>
  );
}

function MessagesTab({ caseId, mode, data, reload }) {
  const { recipient, messages } = data;
  return (
    <div className="space-y-5">
      <RecipientNote recipient={recipient} mode={mode} />
      {mode === "committee" && recipient?.available && <MessageComposer caseId={caseId} onSent={reload} />}
      {messages.length > 0 ? (
        <ul className="space-y-3">
          {messages.map((m) => (
            <MessageItem key={m.id} caseId={caseId} message={m} mode={mode} recipient={recipient} onChanged={reload} />
          ))}
        </ul>
      ) : (
        <p className="text-xs text-text-soft">No messages on this case yet.</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
// Witness links
// ---------------------------------------------------------------------

function NewLinkCard({ created, onDismiss }) {
  const [copied, setCopied] = useState(false);
  const url = witnessUrl(created.path);
  const expires = formatDate(created.link.expiresAt);
  const shareText =
    `The Inquiry Committee at the University of Kotli has asked you to give a witness statement (case ${created.link.caseId}). ` +
    `Open this private link — it works once and expires on ${expires}:\n${url}`;

  function copy() {
    copyText(url).then((ok) => {
      setCopied(ok);
      if (ok) setTimeout(() => setCopied(false), 2500);
    });
  }

  return (
    <div className="rounded-sm border border-gold bg-gold-light/10 p-4">
      <p className="text-sm font-medium text-ink">Link ready{created.link.witnessLabel ? ` for ${created.link.witnessLabel}` : ""}</p>
      <p className="mt-1 text-xs text-text-soft">
        Copy or share it now. For security, the full link is shown only once. Lost it? Withdraw it and create a new one.
      </p>
      <input
        readOnly
        value={url}
        onFocus={(e) => e.target.select()}
        aria-label="Witness link"
        className="mt-3 w-full rounded-sm border border-line bg-white px-3 py-2 font-mono text-xs text-ink"
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={copy} className={ghostBtn}>{copied ? "✓ Copied" : "Copy link"}</button>
        <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer" className={ghostBtn}>
          Send on WhatsApp
        </a>
        <a
          href={`mailto:?subject=${encodeURIComponent(`Witness statement request — ${created.link.caseId}`)}&body=${encodeURIComponent(shareText)}`}
          className={ghostBtn}
        >
          Send by email
        </a>
        {typeof navigator !== "undefined" && navigator.share && (
          <button
            type="button"
            onClick={() => navigator.share({ title: "Witness statement request", text: shareText }).catch(() => {})}
            className={ghostBtn}
          >
            Share…
          </button>
        )}
        <button type="button" onClick={onDismiss} className="ml-auto text-xs text-text-soft underline underline-offset-4 hover:text-ink">
          Done
        </button>
      </div>
    </div>
  );
}

function CreateLinkForm({ caseId, onCreated }) {
  const [form, setForm] = useState({ witnessLabel: "", note: "", expiresInDays: "14" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (name) => (e) => {
    setForm((f) => ({ ...f, [name]: e.target.value }));
    setError("");
  };

  function submit(event) {
    event.preventDefault();
    setBusy(true);
    createWitnessLink(caseId, {
      witnessLabel: form.witnessLabel.trim() || undefined,
      note: form.note.trim() || undefined,
      expiresInDays: Number(form.expiresInDays),
    })
      .then((data) => {
        setForm({ witnessLabel: "", note: "", expiresInDays: form.expiresInDays });
        onCreated(data);
      })
      .catch((err) => setError(errorText(err)))
      .finally(() => setBusy(false));
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
        <div>
          <label htmlFor={`wl-label-${caseId}`} className={labelClass}>
            Who is it for? <span className="font-normal text-text-soft">(only the committee sees this)</span>
          </label>
          <input
            id={`wl-label-${caseId}`}
            value={form.witnessLabel}
            onChange={set("witnessLabel")}
            maxLength={120}
            placeholder="e.g. Classmate who was in the lab"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor={`wl-exp-${caseId}`} className={labelClass}>Expires after</label>
          <select id={`wl-exp-${caseId}`} value={form.expiresInDays} onChange={set("expiresInDays")} className={inputClass}>
            <option value="3">3 days</option>
            <option value="7">7 days</option>
            <option value="14">14 days</option>
            <option value="30">30 days</option>
          </select>
        </div>
      </div>
      <div>
        <label htmlFor={`wl-note-${caseId}`} className={labelClass}>
          Note to the witness <span className="font-normal text-text-soft">(optional, they will see it)</span>
        </label>
        <textarea
          id={`wl-note-${caseId}`}
          rows={2}
          value={form.note}
          onChange={set("note")}
          maxLength={600}
          placeholder="e.g. Please describe what you saw in the CS lab on 3 September."
          className={`${inputClass} resize-none`}
        />
        <p className="mt-1 text-xs text-text-soft">Don't name the complainant or the respondent here.</p>
      </div>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className={primaryBtn}>{busy ? "Creating…" : "Create witness link"}</button>
    </form>
  );
}

function LinkItem({ caseId, link, onChanged }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const meta = LINK_STATE[link.state] || LINK_STATE.active;
  const canWithdraw = link.state === "active" || link.state === "opened";

  function withdraw() {
    if (!window.confirm("Withdraw this link? The witness won't be able to use it.")) return;
    setBusy(true);
    revokeWitnessLink(caseId, link.id)
      .then(onChanged)
      .catch((err) => setError(errorText(err)))
      .finally(() => setBusy(false));
  }

  return (
    <li className="rounded-sm border border-line bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-ink">{link.witnessLabel || "Witness"}</span>
            <Chip classes={meta.classes}>{meta.label}</Chip>
          </div>
          <p className="mt-0.5 text-xs text-text-soft">
            Created by {link.createdByName} on {formatDate(link.createdAt)}
            {link.state === "submitted"
              ? ` · statement sent ${formatDateTime(link.statement.submittedAt)}`
              : link.state === "revoked"
                ? ` · withdrawn by ${link.revokedByName}`
                : ` · expires ${formatDate(link.expiresAt)}`}
          </p>
          {link.note && <p className="mt-1 text-xs italic text-text-soft">Note: {link.note}</p>}
        </div>
        <div className="flex gap-2">
          {link.statement && (
            <button type="button" onClick={() => setOpen((v) => !v)} className={ghostBtn}>
              {open ? "Hide statement" : "Read statement"}
            </button>
          )}
          {canWithdraw && (
            <button type="button" onClick={withdraw} disabled={busy} className={ghostBtn}>
              {busy ? "Withdrawing…" : "Withdraw"}
            </button>
          )}
        </div>
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
      {open && link.statement && (
        <div className="mt-3 rounded-sm border border-line bg-paper-alt p-4">
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-text-soft">Name</dt>
              <dd className="text-ink">{link.statement.name}</dd>
            </div>
            <div>
              <dt className="text-xs text-text-soft">Relation</dt>
              <dd className="text-ink">{link.statement.relation || "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-text-soft">Contact</dt>
              <dd className="break-words text-ink">{link.statement.contact || "—"}</dd>
            </div>
          </dl>
          <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink">{link.statement.text}</p>
        </div>
      )}
    </li>
  );
}

function WitnessTab({ caseId, mode, links, caseResolved, reload }) {
  const [created, setCreated] = useState(null);

  return (
    <div className="space-y-5">
      {mode === "committee" && (
        <>
          <p className="text-xs leading-relaxed text-text-soft">
            Create a private link for one witness. They can write a statement without an HRS account. Each link works once and
            expires. The witness sees only the case reference, your committee's name and your note — never the complaint or the
            people involved. Statements are visible to the committee and the Registrar only.
          </p>
          {created && <NewLinkCard created={created} onDismiss={() => setCreated(null)} />}
          {caseResolved ? (
            <p className="text-xs text-text-soft">This case is resolved, so new witness links can't be created.</p>
          ) : (
            !created && (
              <CreateLinkForm
                caseId={caseId}
                onCreated={(data) => {
                  setCreated(data);
                  reload();
                }}
              />
            )
          )}
        </>
      )}
      {links.length > 0 ? (
        <ul className="space-y-3">
          {links.map((l) => (
            <LinkItem key={l.id} caseId={caseId} link={l} onChanged={reload} />
          ))}
        </ul>
      ) : (
        <p className="text-xs text-text-soft">No witness links on this case yet.</p>
      )}
    </div>
  );
}


// ---------------------------------------------------------------------
// Respondent: statement of charges and written defence (HEC §8.4)
// ---------------------------------------------------------------------

const NOTICE_STATE = {
  awaiting: { label: "Not opened yet", classes: "bg-paper-alt text-text-soft border border-line" },
  opened: { label: "Charges read", classes: "bg-gold-light/25 text-ink" },
  received: { label: "Defence received", classes: "bg-ink text-paper" },
  overdue: { label: "Defence overdue — may proceed ex parte", classes: "bg-orange-50 text-orange-900 border border-orange-200" },
  revoked: { label: "Withdrawn", classes: "bg-paper-alt text-text-soft border border-line" },
  closed: { label: "Closed — no defence", classes: "bg-paper-alt text-text-soft border border-line" },
};

function NewNoticeCard({ created, onDismiss }) {
  const [copied, setCopied] = useState(false);
  const url = witnessUrl(created.path);
  const due = formatDate(created.notice.defenceDueAt);
  const shareText =
    `The Inquiry Committee at the University of Kotli has issued a statement of charges to you (inquiry ${created.notice.caseId}). ` +
    `Read it and send your written defence by ${due} through this private link:\n${url}`;
  return (
    <div className="rounded-sm border border-gold bg-gold-light/10 p-4">
      <p className="text-sm font-medium text-ink">Statement of charges issued</p>
      <p className="mt-1 text-xs text-text-soft">
        {created.notice.emailedToAccount
          ? "The link was also emailed to the respondent's portal account. "
          : "The respondent has no portal account, so send them this link. "}
        For security, the full link is shown only once.
      </p>
      <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Respondent link" className="mt-3 w-full rounded-sm border border-line bg-white px-3 py-2 font-mono text-xs text-ink" />
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => copyText(url).then((ok) => { setCopied(ok); if (ok) setTimeout(() => setCopied(false), 2500); })}
          className={ghostBtn}
        >
          {copied ? "✓ Copied" : "Copy link"}
        </button>
        <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer" className={ghostBtn}>Send on WhatsApp</a>
        <a href={`mailto:?subject=${encodeURIComponent(`Statement of charges — inquiry ${created.notice.caseId}`)}&body=${encodeURIComponent(shareText)}`} className={ghostBtn}>Send by email</a>
        <button type="button" onClick={onDismiss} className="ml-auto text-xs text-text-soft underline underline-offset-4 hover:text-ink">Done</button>
      </div>
    </div>
  );
}

function IssueNoticeForm({ caseId, defaultLabel, onIssued }) {
  const [form, setForm] = useState({ respondentLabel: defaultLabel || "", charges: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function submit(event) {
    event.preventDefault();
    if (form.charges.trim().length < 30) return setError("Write the charges in at least 30 characters.");
    setBusy(true);
    issueRespondentNotice(caseId, { respondentLabel: form.respondentLabel.trim() || undefined, charges: form.charges.trim() })
      .then(onIssued)
      .catch((err) => setError(errorText(err)))
      .finally(() => setBusy(false));
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor={`rn-label-${caseId}`} className={labelClass}>
          Issued to <span className="font-normal text-text-soft">(only the committee and the Registrar see this)</span>
        </label>
        <input id={`rn-label-${caseId}`} value={form.respondentLabel} onChange={(e) => setForm((f) => ({ ...f, respondentLabel: e.target.value }))} maxLength={120} className={inputClass} />
      </div>
      <div>
        <label htmlFor={`rn-charges-${caseId}`} className={labelClass}>Statement of charges</label>
        <textarea
          id={`rn-charges-${caseId}`}
          rows={6}
          value={form.charges}
          onChange={(e) => { setForm((f) => ({ ...f, charges: e.target.value })); setError(""); }}
          maxLength={4000}
          placeholder="State each allegation: what conduct is alleged, roughly when and where, and which rule it may breach. Don't reveal more about the complainant than the respondent needs to answer."
          className={`${inputClass} resize-y`}
        />
      </div>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className={primaryBtn}>{busy ? "Issuing…" : "Issue charges and create link"}</button>
    </form>
  );
}

function NoticeItem({ caseId, n, onChanged }) {
  const [open, setOpen] = useState(n.state === "received");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const meta = NOTICE_STATE[n.state] || NOTICE_STATE.awaiting;
  const canWithdraw = !n.defence && !n.revokedAt;
  function withdraw() {
    if (!window.confirm("Withdraw this statement of charges? The link will stop working; you can then issue a corrected one.")) return;
    setBusy(true);
    revokeRespondentNotice(caseId, n.id).then(onChanged).catch((err) => setError(errorText(err))).finally(() => setBusy(false));
  }
  return (
    <li className="rounded-sm border border-line bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-ink">{n.respondentLabel || "Respondent"}</span>
            <Chip classes={meta.classes}>{meta.label}</Chip>
          </div>
          <p className="mt-0.5 text-xs text-text-soft">
            Issued by {n.issuedByName} on {formatDate(n.issuedAt)}
            {n.issuedOnTime === false ? " (after the 3-day target)" : n.issuedOnTime ? " (within 3 days)" : ""} · defence due {formatDate(n.defenceDueAt)}
            {n.openedAt ? ` · read ${formatDateTime(n.openedAt)}` : ""}
            {n.emailedToAccount ? " · emailed to their account" : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setOpen((v) => !v)} className={ghostBtn}>{open ? "Hide" : n.defence ? "Read defence" : "Show charges"}</button>
          {canWithdraw && <button type="button" onClick={withdraw} disabled={busy} className={ghostBtn}>{busy ? "Withdrawing…" : "Withdraw"}</button>}
        </div>
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
      {open && (
        <div className="mt-3 space-y-3">
          <div className="rounded-sm border border-line bg-paper-alt p-3">
            <p className="text-xs uppercase tracking-[0.08em] text-text-soft">Charges</p>
            <p className="mt-1 whitespace-pre-line text-sm text-ink">{n.charges}</p>
          </div>
          {n.defence && (
            <div className="rounded-sm border border-line bg-white p-3">
              <p className="text-xs uppercase tracking-[0.08em] text-text-soft">
                Written defence — {n.defence.name}, {formatDateTime(n.defence.submittedAt)}{n.defence.late ? " (late)" : ""}
              </p>
              <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink">{n.defence.text}</p>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function RespondentTab({ caseId, mode, data, caseResolved, reload }) {
  const [created, setCreated] = useState(null);
  const dueBy = data.chargesDueBy ? formatDate(data.chargesDueBy) : null;
  return (
    <div className="space-y-5">
      <p className="text-xs leading-relaxed text-text-soft">
        HEC Policy §8.4: issue the statement of charges within 3 days of the complaint{dueBy ? ` (by ${dueBy})` : ""}. The respondent then has{" "}
        {data.defenceDays} days to reply in writing; if no defence arrives, the inquiry may proceed ex parte. The respondent reads the charges
        through a private link — they never see the complainant's report or identity. Their defence is part of what the AI agent examines.
      </p>
      {mode === "committee" && created && <NewNoticeCard created={created} onDismiss={() => setCreated(null)} />}
      {mode === "committee" && !created && data.canIssue && (
        <IssueNoticeForm
          caseId={caseId}
          defaultLabel={data.respondentRole || ""}
          onIssued={(res) => {
            setCreated(res);
            reload();
          }}
        />
      )}
      {mode === "committee" && caseResolved && <p className="text-xs text-text-soft">This case is resolved, so charges can't be issued.</p>}
      {data.notices.length ? (
        <ul className="space-y-3">
          {data.notices.map((n) => (
            <NoticeItem key={n.id} caseId={caseId} n={n} onChanged={reload} />
          ))}
        </ul>
      ) : (
        <p className="text-xs text-text-soft">No statement of charges has been issued on this case yet.</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
// Container
// ---------------------------------------------------------------------

function CaseInvestigationTools({ caseId, mode = "committee", caseResolved = false }) {
  const [tab, setTab] = useState("messages");
  const [messagesData, setMessagesData] = useState(null);
  const [links, setLinks] = useState(null);
  const [respondent, setRespondent] = useState(null);
  const [error, setError] = useState("");

  const loadMessages = useCallback(
    () =>
      getCaseMessages(caseId)
        .then((data) => {
          setMessagesData(data);
          // Keep the "New reply" flags on screen for this visit, but clear them for next time.
          if (mode === "committee" && data?.messages?.some((m) => m.unreadByCommittee)) markCaseMessagesRead(caseId).catch(() => {});
        })
        .catch((err) => setError(errorText(err))),
    [caseId, mode]
  );
  const loadLinks = useCallback(
    () => getWitnessLinks(caseId).then(setLinks).catch((err) => setError(errorText(err))),
    [caseId]
  );

  const loadRespondent = useCallback(
    () => getRespondentNotices(caseId).then(setRespondent).catch((err) => setError(errorText(err))),
    [caseId]
  );

  useEffect(() => {
    loadMessages();
    loadLinks();
    loadRespondent();
  }, [loadMessages, loadLinks, loadRespondent]);

  const heldCount = (messagesData?.messages || []).filter((m) => m.delivery === "held_for_admin").length;
  const newReplies = (messagesData?.messages || []).filter((m) => m.unreadByCommittee).length;
  const statements = (links || []).filter((l) => l.state === "submitted").length;

  const tabs = [
    {
      key: "messages",
      label: mode === "admin" ? "Messages to the complainant" : "Message the complainant",
      badge: mode === "admin" ? heldCount || null : newReplies || null,
    },
    { key: "witness", label: "Witness links", badge: statements || null },
    { key: "respondent", label: "Respondent", badge: (respondent?.notices || []).filter((n) => n.state === "received").length || null },
  ];

  return (
    <section className="rounded-sm border border-line bg-paper p-5" aria-label="Investigation tools">
      <h3 className="font-serif text-lg text-ink">{mode === "admin" ? "Committee investigation" : "Investigation tools"}</h3>
      <p className="mt-1 text-xs text-text-soft">
        {mode === "admin"
          ? "What the committee has sent to the complainant, the witness statements it has collected, and the charges and defence of the respondent. Every action is audit-logged."
          : "Contact the complainant, collect witness statements and issue the charges to the respondent. Every action is recorded in the audit log."}
      </p>

      <div role="tablist" className="mt-4 flex flex-wrap gap-2 border-b border-line">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`-mb-px inline-flex items-center gap-2 border-b-2 px-1 pb-2.5 text-sm transition-colors ${
              tab === t.key ? "border-ink font-medium text-ink" : "border-transparent text-text-soft hover:text-ink"
            }`}
          >
            {t.label}
            {t.badge ? <span className="rounded-full bg-gold px-1.5 text-[11px] font-medium text-paper">{t.badge}</span> : null}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {error && <p role="alert" className="mb-4 text-xs text-red-700">{error}</p>}
        {tab === "messages" &&
          (messagesData ? (
            <MessagesTab caseId={caseId} mode={mode} data={messagesData} reload={loadMessages} />
          ) : (
            !error && <p className="text-xs text-text-soft">Loading messages…</p>
          ))}
        {tab === "respondent" &&
          (respondent ? (
            <RespondentTab caseId={caseId} mode={mode} data={respondent} caseResolved={caseResolved} reload={loadRespondent} />
          ) : (
            !error && <p className="text-xs text-text-soft">Loading…</p>
          ))}
        {tab === "witness" &&
          (links ? (
            <WitnessTab caseId={caseId} mode={mode} links={links} caseResolved={caseResolved} reload={loadLinks} />
          ) : (
            !error && <p className="text-xs text-text-soft">Loading witness links…</p>
          ))}
      </div>
    </section>
  );
}

export default CaseInvestigationTools;
