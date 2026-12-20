import { useEffect, useState } from "react";
import { getMyPendingReviewCount } from "../services/reviewService.js";

/** Counter next to "Case reviews" in the committee sidebar: reviews waiting for your vote. Renders nothing at zero. */
function PendingReviewsBadge() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const refresh = () => getMyPendingReviewCount().then((n) => !cancelled && setCount(n)).catch(() => {});
    refresh();
    const timer = setInterval(refresh, 60 * 1000);
    window.addEventListener("focus", refresh);
    window.addEventListener("hrs-reviews-changed", refresh);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("hrs-reviews-changed", refresh);
    };
  }, []);
  if (!count) return null;
  return (
    <span className="ml-auto rounded-full bg-gold px-1.5 text-[11px] font-medium leading-5 text-paper" aria-label={`${count} review${count === 1 ? "" : "s"} waiting for your response`}>
      {count}
    </span>
  );
}

export default PendingReviewsBadge;
