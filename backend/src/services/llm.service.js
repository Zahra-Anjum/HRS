// -----------------------------------------------------------------------
// LLM client — thin wrapper around the Google Gemini API (generateContent).
// Uses Node 18+'s built-in fetch, so no extra SDK dependency is needed.
// Docs: https://ai.google.dev/gemini-api/docs/text-generation
//
// Used by:
//   * chat.service.js        — the chatbot (complete)
//   * caseSolution.service.js — the AI case-solution agent (completeJson)
//
// Same exported interface as the previous Claude client (isEnabled /
// complete), so the chatbot code that calls it did not need to change shape.
// -----------------------------------------------------------------------

const env = require("../config/env");
const logger = require("../utils/logger");

// This system handles harassment complaints, so users describe harassment.
// Gemini's default filters could block a legitimate question about it; only
// block content the API rates as high-risk.
const SAFETY_SETTINGS = [
  "HARM_CATEGORY_HARASSMENT",
  "HARM_CATEGORY_HATE_SPEECH",
  "HARM_CATEGORY_SEXUALLY_EXPLICIT",
  "HARM_CATEGORY_DANGEROUS_CONTENT",
].map((category) => ({ category, threshold: "BLOCK_ONLY_HIGH" }));

function isEnabled() {
  return Boolean(env.ai.apiKey);
}

/** Gemini 2.x models use a thinking *budget*, not a thinking *level* — don't send one they'd reject. */
function supportsThinkingLevel(model) {
  return !/^gemini-(1|2)\./i.test(String(model || ""));
}

/** [{role:"user"|"assistant", content}] → Gemini `contents`. */
function toContents(messages) {
  return messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: String(m.content || "") }],
  }));
}

/** The whole conversation as a single user turn (always valid, used as the retry shape). */
function flattenContents(messages) {
  if (messages.length === 1) return toContents(messages);
  const transcript = messages
    .slice(0, -1)
    .map((m) => `${m.role === "assistant" ? "Assistant" : "User"}: ${m.content}`)
    .join("\n\n");
  const last = messages[messages.length - 1];
  return [
    {
      role: "user",
      parts: [{ text: `Conversation so far:\n${transcript}\n\nThe user's new message (answer this):\n${last.content}` }],
    },
  ];
}

class GeminiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "GeminiError";
    this.status = status;
  }
}

/** One generateContent call. Returns { text, finishReason, model }. */
async function callGemini({ model, system, contents, maxTokens, thinkingLevel, json, schema, timeoutMs, safety = true }) {
  const generationConfig = { maxOutputTokens: maxTokens };
  if (thinkingLevel && supportsThinkingLevel(model)) generationConfig.thinkingConfig = { thinkingLevel };
  if (json) generationConfig.responseMimeType = "application/json";
  if (json && schema) generationConfig.responseSchema = schema;

  const body = { contents, generationConfig };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  if (safety) body.safetySettings = SAFETY_SETTINGS;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${env.ai.apiBase}/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json", "x-goog-api-key": env.ai.apiKey },
      body: JSON.stringify(body),
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok) {
      const detail = payload?.error?.message || `HTTP ${res.status}`;
      throw new GeminiError(`Gemini API error (${model}): ${detail}`, res.status);
    }
    if (payload?.promptFeedback?.blockReason) {
      throw new GeminiError(`Gemini blocked the request (${payload.promptFeedback.blockReason}).`, 200);
    }
    const candidate = payload?.candidates?.[0];
    const text = (candidate?.content?.parts || [])
      .filter((p) => typeof p.text === "string" && !p.thought)
      .map((p) => p.text)
      .join("")
      .trim();
    if (!text) {
      throw new GeminiError(`Gemini returned an empty reply (finishReason: ${candidate?.finishReason || "unknown"}).`, 200);
    }
    return { text, finishReason: candidate?.finishReason, model };
  } catch (err) {
    if (err.name === "AbortError") throw new GeminiError(`Gemini API timed out after ${timeoutMs}ms.`, 408);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Runs a request; if Gemini rejects its shape (HTTP 400 — e.g. a thinking
 * level or schema the chosen model doesn't support), retries once with a
 * plain request: no thinking config, no schema, conversation flattened.
 */
async function withShapeFallback(args, messages) {
  try {
    return await callGemini({ ...args, contents: toContents(messages) });
  } catch (err) {
    if (err.status !== 400) throw err;
    logger.warn(`${err.message} — retrying with a simpler request.`);
    return callGemini({ ...args, thinkingLevel: "", schema: undefined, contents: flattenContents(messages) });
  }
}

/**
 * Chat-style completion.
 * @param {{ system: string, messages: Array<{role:"user"|"assistant", content:string}>, maxTokens?: number,
 *           model?: string, thinkingLevel?: string, timeoutMs?: number }} args
 * @returns {Promise<string>} the model's text reply
 */
async function complete({ system, messages, maxTokens, model, thinkingLevel, timeoutMs }) {
  if (!isEnabled()) throw new Error("AI assistant is not configured (GEMINI_API_KEY is empty).");
  const { text } = await withShapeFallback(
    {
      model: model || env.ai.model,
      system,
      maxTokens: maxTokens || env.ai.maxTokens,
      thinkingLevel: thinkingLevel ?? env.ai.thinkingLevel,
      timeoutMs: timeoutMs || env.ai.timeoutMs,
    },
    messages
  );
  return text;
}

/** Pulls the first JSON object out of a reply (tolerates ```json fences or stray prose). */
function parseJsonObject(text) {
  const cleaned = String(text || "")
    .replace(/^\s*```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error("Gemini did not return valid JSON.");
  }
}

/**
 * Structured completion: asks Gemini for JSON (optionally matching `schema`,
 * an OpenAPI-style Gemini responseSchema) and returns the parsed object.
 * @returns {Promise<{ data: object, model: string }>}
 */
async function completeJson({ system, prompt, schema, model, maxTokens, thinkingLevel, timeoutMs }) {
  if (!isEnabled()) throw new Error("AI is not configured (GEMINI_API_KEY is empty).");
  const result = await withShapeFallback(
    {
      model: model || env.ai.solutionModel,
      system,
      maxTokens: maxTokens || env.ai.solutionMaxTokens,
      thinkingLevel: thinkingLevel ?? env.ai.solutionThinkingLevel,
      timeoutMs: timeoutMs || env.ai.solutionTimeoutMs,
      json: true,
      schema,
    },
    [{ role: "user", content: prompt }]
  );
  return { data: parseJsonObject(result.text), model: result.model };
}

/**
 * Structured completion with files attached: `parts` is a Gemini parts array
 * (text, inlineData, fileData), so the model can look at photos, PDFs,
 * audio and video. On HTTP 400 it retries once without the thinking level
 * and schema (keeping the parts); the caller decides what to drop if the
 * files themselves are rejected.
 * @returns {Promise<{ data: object, model: string }>}
 */
async function completeJsonParts({ system, parts, schema, model, maxTokens, thinkingLevel, timeoutMs }) {
  if (!isEnabled()) throw new Error("AI is not configured (GEMINI_API_KEY is empty).");
  const args = {
    model: model || env.ai.solutionModel,
    system,
    maxTokens: maxTokens || env.ai.solutionMaxTokens,
    thinkingLevel: thinkingLevel ?? env.ai.solutionThinkingLevel,
    timeoutMs: timeoutMs || env.ai.solutionTimeoutMs,
    json: true,
    schema,
  };
  const contents = [{ role: "user", parts }];
  let result;
  try {
    result = await callGemini({ ...args, contents });
  } catch (err) {
    if (err.status !== 400) throw err;
    logger.warn(`${err.message} — retrying without the thinking level and schema.`);
    result = await callGemini({ ...args, thinkingLevel: "", schema: undefined, contents });
  }
  return { data: parseJsonObject(result.text), model: result.model };
}

if (!isEnabled()) {
  logger.info("AI: GEMINI_API_KEY not set — chatbot uses built-in answers; case solutions use built-in HEC policy rules.");
} else {
  logger.info(`AI: Gemini enabled (chat: ${env.ai.model}, case solutions: ${env.ai.solutionModel}).`);
}

module.exports = { isEnabled, complete, completeJson, completeJsonParts, _internal: { parseJsonObject, flattenContents, toContents, supportsThinkingLevel } };
