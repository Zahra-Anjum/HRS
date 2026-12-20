import { useEffect, useState } from "react";
import { getMyUnreadCount } from "../services/investigationService.js";
import { MESSAGES_UPDATED_EVENT } from "../services/useMyMessages.js";

const POLL_MS = 60 * 1000;

/** Small unread counter shown next to "Messages" in the sidebar. Renders nothing at zero. */
function UnreadMessagesBadge({ className = "" }) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const refresh = () =>
      getMyUnreadCount()
        .then((n) => !cancelled && setCount(n))
        .catch(() => {}); // a badge must never break the page
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    window.addEventListener(MESSAGES_UPDATED_EVENT, refresh);
    window.addEventListener("focus", refresh);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener(MESSAGES_UPDATED_EVENT, refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  if (!count) return null;
  return (
    <span
      className={`ml-auto rounded-full bg-gold px-1.5 text-[11px] font-medium leading-5 text-paper ${className}`}
      aria-label={`${count} unread message${count === 1 ? "" : "s"}`}
    >
      {count}
    </span>
  );
}

export default UnreadMessagesBadge;
