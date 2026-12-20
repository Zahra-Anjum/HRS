import { useCallback, useEffect, useState } from "react";
import { errorText, getMyMessages } from "./investigationService.js";

/** Fired after the complainant reads or replies, so the sidebar's unread badge refreshes immediately. */
export const MESSAGES_UPDATED_EVENT = "hrs:messages-updated";
export const announceMessagesUpdated = () => window.dispatchEvent(new Event(MESSAGES_UPDATED_EVENT));

/** The signed-in complainant's messages from the inquiry committee (optionally for one case). */
export function useMyMessages(caseId) {
  const [messages, setMessages] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    getMyMessages(caseId)
      .then((list) => setMessages(list || []))
      .catch((err) => setError(errorText(err, "Couldn't load your messages.")));
  }, [caseId]);

  useEffect(() => {
    load();
  }, [load]);

  const replaceOne = useCallback((updated) => {
    setMessages((prev) => (prev || []).map((m) => (m.id === updated.id ? updated : m)));
  }, []);

  return { messages, error, reload: load, replaceOne };
}
