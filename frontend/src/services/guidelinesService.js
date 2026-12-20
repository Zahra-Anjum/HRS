// Content service — talks to the backend's guideline/FAQ endpoints
// (/api/content/*).

import { api } from "./apiClient.js";

export function getGuidelineSections() {
  return api.get("/content/inquiry-guidelines");
}

/** Backend stores {question, answer}; the FAQ UI reads {q, a}. */
export function getFaqItems() {
  return api.get("/content/inquiry-faq").then((items) => items.map((f) => ({ q: f.question, a: f.answer })));
}
