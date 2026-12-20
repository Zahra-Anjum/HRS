import { useEffect, useState } from "react";
import { getMyAssignedCount } from "../services/assignmentService.js";

/** Open-case counter next to "Assigned to me" in the committee sidebar. Renders nothing at zero. */
function AssignedCasesBadge() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const refresh = () => getMyAssignedCount().then((n) => !cancelled && setCount(n)).catch(() => {});
    refresh();
    const timer = setInterval(refresh, 60 * 1000);
    window.addEventListener("focus", refresh);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  if (!count) return null;
  return (
    <span className="ml-auto rounded-full bg-gold px-1.5 text-[11px] font-medium leading-5 text-paper" aria-label={`${count} open assigned case${count === 1 ? "" : "s"}`}>
      {count}
    </span>
  );
}

export default AssignedCasesBadge;
