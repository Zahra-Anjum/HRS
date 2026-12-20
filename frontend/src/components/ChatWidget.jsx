import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { sendMessage } from "../services/chatService.js";

const QUICK_REPLIES = [
  "How do I file a report?",
  "Is it really anonymous?",
  "What happens after I file?",
  "I need urgent help",
  "Who decides my case?",
];

function Avatar() {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-gold-light">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true">
        <path
          d="M12 3c-4.4 0-8 3.1-8 7 0 2.2 1.1 4.2 3 5.6V19l3.3-1.8c.6.1 1.1.2 1.7.2 4.4 0 8-3.1 8-7s-3.6-7-8-7Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

function Bubble({ from, tone, text, cta }) {
  const isUser = from === "user";
  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] rounded-2xl rounded-tr-sm bg-ink px-4 py-2.5 text-sm text-paper">{text}</div>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-2.5">
      <Avatar />
      <div className="max-w-[85%] space-y-2">
        <div
          className={`whitespace-pre-line rounded-2xl rounded-tl-sm px-4 py-2.5 text-sm leading-relaxed ${
            tone === "crisis" ? "border border-red-200 bg-red-50 text-red-800" : "bg-paper-alt text-ink"
          }`}
        >
          {text}
        </div>
        {cta && (
          <Link
            to={cta.to}
            className="inline-block rounded-full border border-ink px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-ink hover:text-paper"
          >
            {cta.label} →
          </Link>
        )}
      </div>
    </div>
  );
}

function ChatWidget() {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([
    {
      from: "bot",
      tone: "default",
      text:
        "Hello, I'm the Harassment Reporting System assistant. Ask me anything — I'll answer in detail. I can explain the harassment policy, walk you through the reporting process, or just listen — in English or Urdu. This is guidance only, not legal advice. Please don't share names or personal details here — the confidential report form is the right place for those.",
    },
  ]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const listRef = useRef(null);

  useEffect(() => {
    function handleOpenEvent() {
      setOpen(true);
    }
    window.addEventListener("hrs-open-chat", handleOpenEvent);
    return () => window.removeEventListener("hrs-open-chat", handleOpenEvent);
  }, []);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, open, typing]);

  function send(text) {
    const trimmed = text.trim();
    if (!trimmed) return;
    // Recent conversation (minus the opening greeting) so the assistant can
    // understand follow-ups like "and how long does that take?".
    const history = messages.slice(1).map((m) => ({ role: m.from === "user" ? "user" : "assistant", content: m.text }));
    setMessages((prev) => [...prev, { from: "user", text: trimmed }]);
    setInput("");
    setTyping(true);
    sendMessage(trimmed, history)
      .then((reply) => {
        setMessages((prev) => [...prev, { from: "bot", ...reply }]);
      })
      .catch(() => {
        setMessages((prev) => [
          ...prev,
          { from: "bot", tone: "default", text: "Sorry, I couldn't send that. Please try again." },
        ]);
      })
      .finally(() => setTyping(false));
  }

  function handleSubmit(event) {
    event.preventDefault();
    send(input);
  }

  const hiddenOnRoutes = ["/login", "/register"];
  if (hiddenOnRoutes.includes(location.pathname)) {
    return null;
  }

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3 sm:bottom-6 sm:right-6 max-sm:bottom-3 max-sm:right-3">
      {open && (
        <div
          role="dialog"
          aria-label="Harassment Reporting System assistant"
          className="flex h-[min(34rem,calc(100dvh-7rem))] w-[min(25rem,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-2xl border border-line bg-paper shadow-2xl"
        >
          <div className="flex items-center justify-between gap-3 bg-ink px-4 py-3.5">
            <div className="flex items-center gap-2.5">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gold-light opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-gold-light" />
              </span>
              <div>
                <p className="text-sm font-medium text-paper">Harassment Reporting System Assistant</p>
                <p className="text-[11px] text-paper/55">Guidance only — not legal advice</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close assistant"
              className="flex h-7 w-7 items-center justify-center rounded-full text-paper/70 hover:bg-paper/10 hover:text-paper"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true">
                <path d="M6 6 18 18M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <div ref={listRef} className="flex-1 space-y-4 overflow-y-auto bg-paper px-4 py-4">
            {messages.map((m, i) => (
              <Bubble key={i} from={m.from} tone={m.tone} text={m.text} cta={m.cta} />
            ))}

            {typing && (
              <div className="flex items-center gap-2.5">
                <Avatar />
                <div className="flex items-center gap-1 rounded-2xl rounded-tl-sm bg-paper-alt px-4 py-3">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-text-soft/60 [animation-delay:-0.3s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-text-soft/60 [animation-delay:-0.15s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-text-soft/60" />
                </div>
              </div>
            )}

            {messages.length === 1 && !typing && (
              <div className="flex flex-wrap gap-2 pl-[2.6rem]">
                {QUICK_REPLIES.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => send(q)}
                    className="rounded-full border border-line px-3 py-1.5 text-xs text-text-soft transition-colors hover:border-ink hover:text-ink"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-line bg-paper px-3 py-3">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type a message…"
              aria-label="Message the assistant"
              className="flex-1 rounded-full border border-line bg-white px-4 py-2 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || typing}
              aria-label="Send message"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink text-paper transition-colors hover:bg-ink-light disabled:opacity-40"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true">
                <path d="m4 12 16-7-6.5 16-2.5-6.5L4 12Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
              </svg>
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? "Close assistant" : "Open the Harassment Reporting System assistant"}
        className="flex h-14 w-14 items-center justify-center rounded-full bg-ink text-paper shadow-lg shadow-ink/25 transition-transform hover:scale-105 max-sm:h-12 max-sm:w-12"
      >
        {open ? (
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
            <path d="M6 6 18 18M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">
            <path
              d="M12 3c-4.97 0-9 3.58-9 8 0 2.39 1.17 4.53 3.03 6.02L5 21l4.24-1.7c.88.18 1.8.28 2.76.28 4.97 0 9-3.58 9-8s-4.03-8-9-8Z"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </button>
    </div>
  );
}

export default ChatWidget;
