// Chat service — talks to the Conversational Assistant service boundary
// on the backend (/api/assistant/*).

import { api } from "./apiClient.js";

export const COUNSELLING_CONTACT = "+92 5827 960 100";

/**
 * @param {string} message
 * @param {Array<{role: "user"|"assistant", content: string}>} [history] - recent turns, so follow-up questions make sense
 */
export function sendMessage(message, history = []) {
  return api.post("/assistant/messages", { message, history: history.slice(-10) });
}
