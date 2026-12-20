// Tests for the bridge script the app injects into the web frontend
// (src/bridge/injectedScript.js), run in a simulated browser (jsdom).
//   npm test        (from the mobile/ folder)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

// Load the module's source directly so this runs on any Node version
// without needing "type": "module" in the React Native package.json.
const here = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(here, "../src/bridge/injectedScript.js"), "utf8").replace(/^export /gm, "");
const { buildInjectedScript } = new Function(`${source}; return { buildInjectedScript, BRIDGE };`)();

let passed = 0;
let failed = 0;
const check = (condition, label) => {
  if (condition) passed += 1;
  else failed += 1;
  console.log(`  ${condition ? "✓" : "✗"} ${label}`);
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function makePage(platform) {
  const dom = new JSDOM(
    '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body></body></html>',
    { runScripts: "outside-only", url: "http://192.168.1.5:5173/admin" }
  );
  const w = dom.window;
  const messages = [];
  w.ReactNativeWebView = { postMessage: (s) => messages.push(JSON.parse(s)) };
  // jsdom has no object URLs or layout engine; stub them the way a browser behaves.
  let n = 0;
  w.URL.createObjectURL = () => `blob:http://192.168.1.5:5173/${++n}`;
  w.URL.revokeObjectURL = () => {};
  w.Element.prototype.getClientRects = function () {
    return this.__visible ? [1] : [];
  };
  const script = buildInjectedScript({ platform });
  w.eval(script);
  w.eval(script); // the app injects it twice (before and after load); must be idempotent
  return { w, messages };
}

function fileBytes(messages, id) {
  const chunks = messages.filter((m) => m.type === "file-chunk" && m.id === id).sort((a, b) => a.index - b.index);
  return Buffer.concat(chunks.map((c) => Buffer.from(c.data, "base64")));
}

async function waitForEnd(messages, id) {
  for (let i = 0; i < 400; i += 1) {
    if (messages.some((m) => m.type === "file-end" && m.id === id)) return true;
    await sleep(10);
  }
  return false;
}

console.log("Bridge bootstrap");
{
  const { w, messages } = makePage("ios");
  await sleep(20);
  check(typeof w.__HRS_NATIVE__.handleBack === "function", "installs once, even when injected twice");
  check(messages.filter((m) => m.type === "ready").length === 1, "sends a single ready message");
  check(/maximum-scale=1/.test(w.document.querySelector("meta[name=viewport]").content), "iOS: stops zoom-on-focus");
}

console.log("Downloads");
{
  const { w, messages } = makePage("android");
  // Exactly how AdminReports.jsx downloads a CSV: click, then revoke immediately.
  w.eval(`
    const blob = new Blob(['"Case ID","Status"\\n"HRS-2026-0128","Resolved"'], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.setAttribute("download", "hrs-uok-complaints-export.csv");
    document.body.appendChild(link); link.click(); document.body.removeChild(link);
    URL.revokeObjectURL(url);
  `);
  await sleep(30);
  const start = messages.find((m) => m.type === "file-start");
  check(start && start.name === "hrs-uok-complaints-export.csv" && start.action === "download", "CSV export keeps its file name");
  check(start && (await waitForEnd(messages, start.id)), "still readable after the page revokes the URL");
  check(start && fileBytes(messages, start.id).toString() === '"Case ID","Status"\n"HRS-2026-0128","Resolved"', "CSV contents intact");

  messages.length = 0;
  const big = crypto.randomBytes(2_500_000);
  w.__big = new w.Uint8Array(big);
  w.eval(`
    const u = URL.createObjectURL(new Blob([window.__big], { type: "video/mp4" }));
    const a = document.createElement("a"); a.href = u; a.download = "statement-recording";
    document.body.appendChild(a); a.click(); a.remove();
  `);
  await sleep(30);
  const video = messages.find((m) => m.type === "file-start");
  check(video && (await waitForEnd(messages, video.id)), "2.5 MB evidence file completes");
  check(messages.filter((m) => m.type === "file-chunk").length === 4, "sent in 768 KB chunks");
  check(video && fileBytes(messages, video.id).equals(big), "reassembles byte-for-byte");
  check(video && video.name === "statement-recording.mp4", "adds a missing extension from the file type");

  messages.length = 0;
  w.eval(`const a = document.createElement("a"); a.href = "#reset-password"; document.body.appendChild(a); a.click();`);
  await sleep(30);
  check(!messages.some((m) => m.type === "file-start"), "ordinary links are left alone");
}

console.log("PDF previews");
{
  const { w } = makePage("android");
  w.eval(`
    window.__pdf = URL.createObjectURL(new Blob(["%PDF-1.7"], { type: "application/pdf" }));
    window.__txt = URL.createObjectURL(new Blob(["hello"], { type: "text/plain" }));
    window.__frame = document.createElement("iframe");
    __frame.setAttribute("src", __pdf);
    document.body.appendChild(__frame);
  `);
  const frame = w.__frame;
  check(!frame.hasAttribute("src") && /Open PDF/.test(frame.getAttribute("srcdoc") || ""), "PDF iframe shows the Open PDF card");
  check(frame.src === w.__pdf, "the page still reads back its own blob URL");
  frame.setAttribute("src", w.__txt);
  check(!frame.hasAttribute("srcdoc") && frame.getAttribute("src") === w.__txt, "non-PDF files display normally");
}

console.log("Android back button");
{
  const { w, messages } = makePage("android");
  let escapes = 0;
  w.addEventListener("keydown", (e) => {
    if (e.key === "Escape") escapes += 1;
  });
  w.__HRS_NATIVE__.handleBack("1");
  check(messages.at(-1).handled === false, "nothing open → app navigates back");
  const viewer = w.document.createElement("div");
  viewer.setAttribute("role", "dialog");
  viewer.setAttribute("aria-modal", "true");
  viewer.__visible = true;
  w.document.body.appendChild(viewer);
  w.__HRS_NATIVE__.handleBack("2");
  check(escapes === 1 && messages.at(-1).handled === true, "closes a full-screen viewer");
  viewer.remove();
  let closed = 0;
  const chat = w.document.createElement("button");
  chat.setAttribute("aria-expanded", "true");
  chat.setAttribute("aria-label", "Close assistant");
  chat.__visible = true;
  chat.addEventListener("click", () => (closed += 1));
  const faq = w.document.createElement("button");
  faq.setAttribute("aria-expanded", "true");
  faq.setAttribute("aria-label", "How do I report?");
  faq.__visible = true;
  w.document.body.append(chat, faq);
  w.__HRS_NATIVE__.handleBack("3");
  check(closed === 1 && messages.at(-1).handled === true, "closes the chat assistant, ignores FAQ toggles");
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
