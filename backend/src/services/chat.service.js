const settingsService = require("./settings.service");
const guidelinesService = require("./guidelines.service");
const llm = require("./llm.service");
const logger = require("../utils/logger");
const Complaint = require("../models/Complaint");
const { REPORTER_ROLES, ROLES } = require("../config/constants");

const CRISIS_PATTERN = /\b(crisis|emergency|suicide|kill myself|hurt myself|self[- ]?harm|unsafe right now|in danger)\b/i;

function crisisResponse(counsellingContact) {
  return {
    tone: "crisis",
    text:
      "If you're in immediate danger, please contact campus security or emergency services right now. " +
      `The UOK counselling centre is also available at ${counsellingContact} and can support you directly, ` +
      "outside of the reporting process. You don't have to go through this alone.",
  };
}

/** Built-in keyword assistant. Also the automatic fallback for the AI assistant below. */
async function replyFor(rawText) {
  const text = (rawText || "").toLowerCase();
  const { institution } = await settingsService.getSettings();
  const counsellingContact = institution.counsellingContact;

  if (CRISIS_PATTERN.test(text)) {
    return crisisResponse(counsellingContact);
  }
  if (/(file|report|complain|submit)/.test(text)) {
    return {
      tone: "default",
      text:
        "Filing a report takes under ten minutes. You'll choose a category, describe what happened, and can attach evidence if you have it — you can also save a draft and come back later. Head to \"File a report\" from your dashboard whenever you're ready.",
      cta: { label: "Go to File a report", to: "/file-report" },
    };
  }
  if (/(anonymous|anonymity|identity|name)/.test(text)) {
    return {
      tone: "default",
      text: "Yes — you can file without giving your name. The respondent never sees who filed an anonymous report, and even the committee only sees what's needed to investigate. You can choose this on step one of filing.",
    };
  }
  if (/(appeal)/.test(text)) {
    const { sla } = await settingsService.getSettings();
    return {
      tone: "default",
      text: `If you disagree with a committee's decision, you have ${sla.appealDays} days from the written outcome to appeal to the Senior Review Panel — a different, more senior reviewer than the one who handled your case.`,
    };
  }
  if (/(status|case|progress|track)/.test(text)) {
    return {
      tone: "default",
      text: "You can check exactly where things stand — status, timeline, and any messages from the committee — under \"My reports\".",
      cta: { label: "Go to My reports", to: "/reports" },
    };
  }
  if (/(policy|hec|rule|law)/.test(text)) {
    const { sla, institution: inst } = await settingsService.getSettings();
    return {
      tone: "default",
      text: `HRS UOK is built around the ${inst.policyReference}. In short: any student, faculty, or staff member can report harassment by a fellow student, faculty member, or staff member, and every case gets a committee-led investigation within ${sla.investigationDays} days.`,
    };
  }
  return {
    tone: "default",
    text: "I can help explain the harassment policy, walk you through filing a report, or just listen. Try one of the quick questions below, or tell me a bit more about what you need.",
  };
}

// =======================================================================
// AI assistant (Google Gemini API — see llm.service.js)
// -----------------------------------------------------------------------
// Answers free-form questions in English, Urdu, or Roman Urdu — accurately
// and in detail — grounded in this system's real settings, SLAs, committee
// guidelines, and FAQ, plus (for a signed-in reporter) the status of their
// own named cases. General questions are answered fully too.
//
// Safety & reliability:
//  * Crisis messages never wait on an external API — they get the fixed
//    crisis response above, instantly.
//  * No API key, a timeout, or any API error → falls back to the detailed
//    built-in answers (builtInReply below), then to replyFor().
// =======================================================================

// Wider than CRISIS_PATTERN: also catches common Urdu / Roman Urdu phrasing.
const EXTENDED_CRISIS_PATTERN =
  /\b(crisis|emergency|suicid\w*|kill (my ?self|me)|end my life|hurt (my ?self|me)|self[- ]?harm|unsafe right now|in danger|khud ?kushi|khudkushi|mar(na)? jana chahta|mar(na)? jana chahti|jaan de)\b|خودکشی|خود کشی|مرنا چاہت/i;

const CTA_MAP = {
  "file-report": { label: "Go to File a report", to: "/file-report" },
  "my-reports": { label: "Go to My reports", to: "/reports" },
  register: { label: "Create an account", to: "/register" },
};

const KNOWLEDGE_TTL_MS = 60 * 1000;
let knowledgeCache = { value: null, expires: 0 };

/** System prompt built from live settings + DB content. Cached for 60s so chats stay fast. */
async function getKnowledgePrompt() {
  if (knowledgeCache.value && Date.now() < knowledgeCache.expires) return knowledgeCache.value;

  const [{ institution, sla, categories, departments }, guidelines, faq] = await Promise.all([
    settingsService.getSettings(),
    guidelinesService.getGuidelineSections().catch(() => []),
    guidelinesService.getFaqItems().catch(() => []),
  ]);

  const guidelineText = guidelines
    .map((g) => `${g.title}:\n${g.points.map((p) => `  - ${p}`).join("\n")}`)
    .join("\n");
  const faqText = faq.map((f) => `Q: ${f.question}\nA: ${f.answer}`).join("\n");

  const prompt = `You are the "Harassment Reporting System Assistant" (HRS UOK Assistant), the help chatbot inside the Harassment Reporting System (HRS-UOK) of ${institution.name}. The system follows the ${institution.policyReference}.

=== HOW TO BEHAVE ===
- Be warm, calm and non-judgemental. Many users are upset or scared. Briefly acknowledge feelings when someone shares something painful, never blame them, and never pressure them to report.
- Reply in the SAME language the user writes in: English, Urdu (اردو script), or Roman Urdu.
- Answer EVERY question accurately, completely and in detail. First give the direct answer in one or two sentences, then explain: the steps, the reasons, the time limits, who is involved, what the user can do next, and any exceptions. A typical answer is 2-5 short paragraphs or a numbered list of steps; very simple questions (greetings, yes/no) can be shorter. Never give a vague one-liner when details would help.
- If a message contains several questions, answer each one, in order.
- Write plain text only. No markdown: no **bold**, no # headings, no tables. For steps use lines starting with "1.", "2."; for lists use lines starting with "- ". Separate paragraphs with a blank line.
- Accuracy first. For anything about HRS-UOK, use ONLY the facts below — quote the exact numbers (days, sizes, roles) given here. If something isn't covered, say clearly that you're not sure and suggest contacting ${institution.supportEmail}. Never invent case details, names, phone numbers, dates, laws or rules.
- You give general guidance, not legal advice. You may explain the HEC policy in general terms.
- Do NOT ask for the respondent's name, or other identifying details, in chat. Those belong in the confidential "File a report" form.
- You cannot file, edit, or look up other people's reports. You can only guide the user to the right page.
- If someone may be in danger or mentions self-harm, tell them to contact campus security / emergency services immediately and the UOK counselling centre at ${institution.counsellingContact}.
- General questions not about HRS-UOK (studies, technology, health, law in general, anything else): answer them fully, accurately and in detail from your general knowledge, like a knowledgeable teacher. If you are not certain of a fact, say so instead of guessing. You may finish by offering help with reporting or the policy, but don't refuse or cut the answer short.
- Questions about harassment law in Pakistan in general: explain the general principles, and say that for their specific situation the user should confirm with the university's legal office or a lawyer.
- Formatting tags (the app removes them before display — never explain them):
  * If you are pointing the user to a page, put ONE of these on the last line: [[CTA:file-report]] or [[CTA:my-reports]] or [[CTA:register]]
  * If the user seems to be in distress or danger, add [[TONE:crisis]] on the last line.

=== FACTS ABOUT HRS-UOK ===
Who can use it:
- Anyone (no account): read the harassment policy and talk to this assistant before deciding whether or how to report.
- Students register with their university registration number. Faculty register with their @uok.edu.pk email. HODs use their @hod.uok.edu.pk email. Inquiry committee members use their @committee.uok.edu.pk email. Creating an account is confirmed with a one-time code (OTP) sent by email; after that, signing in needs only the email/registration number and password.
- Students, Faculty, HODs and Staff can file reports. Reports can be about a fellow student, faculty member, HOD, staff member, or visiting lecturer.

Filing a report (page: "File a report", takes under ten minutes, drafts can be saved):
1. Category & who it is about — choose to report with your name OR anonymously, pick the incident category, the respondent's role and department, and optionally their name.
2. Incident details — date, location, a description (at least 20 characters), optional witnesses, and an option to ask the counselling centre to reach out.
3. Evidence (optional) — screenshots/photos, PDFs, Word documents, text files, audio or video recordings, up to 25MB each. Files are encrypted and only visible to the Registrar and the inquiry committee.
4. Review & submit — confirm the account is accurate (knowingly filing a false report is itself a policy violation).
After submitting, the user gets a case reference like HRS-2026-0128.
Incident categories: ${categories.join(", ")}.
Departments: ${departments.join(", ")}.

Anonymity & confidentiality:
- An anonymous reporter's identity is not stored with the case and is never revealed to anyone — not the respondent, the committee, or even the Registrar.
- The respondent's name is withheld from general view until the case formally moves into investigation.
- Retaliation against a complainant or witness is a separate, serious violation and should be reported straight away.

What happens after filing (case statuses):
- "Pending review": logged and waiting for the Registrar to triage and assign an inquiry committee.
- "Under investigation": an inquiry committee (minimum 3 members, with a Chairperson) is investigating — reviewing evidence and holding hearings, hearing both parties separately.
- The investigation must finish within ${sla.investigationDays} days of filing. Reminders go out ${sla.reminderDays} days before the deadline. If it lapses, the case is automatically flagged "Overdue" for escalation.
- "Resolved": the committee has recorded a written decision. Decisions use the balance of probabilities. Outcomes range from mediation and counselling to formal sanction or escalation.
- Appeals: either party can appeal within ${sla.appealDays} days of the written decision, to the Senior Review Panel (a different, more senior reviewer). The status then becomes "Appeal in review".
- Reporters track status, timeline and committee messages under "My reports" (anonymous reports cannot be tracked from an account, because they are not linked to one).

Roles inside the system:
- Admin: triages complaints, assigns committees, sets priority/status, manages users and committees, views reports/analytics (including a department-wise view of all cases under "Department cases"), and configures settings.
- Committee members: investigate assigned cases, message the complainant, collect witness statements through private links, add notes, record outcomes, and follow the committee guidelines.
- HODs: read-only view of their own department's cases.

How a decision is reached (AI-suggested solution + committee review):
- For every case, the system's AI agent prepares a suggested solution: a neutral summary, severity, the policy points that apply, investigation steps, interim protective measures, a proposed resolution and a recommended finding (upheld, no violation, or escalate to the Senior Review Panel). It supports the committee; it never decides on its own.
- When the Registrar assigns the case to an inquiry committee, the case goes to 3 members of that committee. Each member receives their own PDF copy of the suggested solution and must either agree or disagree; a member who disagrees must explain why.
- If any member disagrees, the proposal is revised (by the AI using the members' reasons, or edited by the Registrar or the panel's Chairperson) and sent back to all 3 members as a new round.
- The final decision is recorded only when all 3 members agree on the same proposal. The complainant then sees the outcome under "My reports" and can appeal within ${sla.appealDays} days.
- The AI agent examines every piece of evidence itself — photos/screenshots, PDFs, Word documents, audio and video — plus witness statements and the complainant's replies to the committee, and says what each item shows and how much weight it carries. It decides under the HEC Policy on Protection Against Harassment in HEIs (Revised 2025), the AJK Protection against Harassment of Women at the Workplace Act 2014, the federal 2010 Act (as amended in 2022), and notes possible offences under PPC s.509 / PECA 2016. It recommends a penalty only from the list those rules allow for the respondent (student or employee).
- The panel is listed with each member's designation, and the AI checks the panel's composition (three members, at least one woman, one from senior management).
- When a member disagrees, the AI agent checks the reason against the evidence and the rules. A valid reason is added to the decision automatically and all 3 members vote again; if it isn't valid, the member is told why. The Registrar or the panel's Chairperson can still accept a reason the AI rejected — people always have the final say.

The Registrar and the Vice Chancellor:
- The Registrar administers HRS UOK: reviews (triages) new reports, forms and deletes inquiry committees, assigns cases to committees, manages user accounts and settings, and acts on the Vice Chancellor's remarks. There is no separate Registrar account.
- Every complaint gets a sensitivity score from its category, who it is against (HOD or faculty), serious signals in the description (sexual misconduct, threats, blackmail, self-harm, stalking, a minor) and its priority: Critical, Sensitive or Standard.
- HIGH-PROFILE (sensitive) cases go to the Vice Chancellor: Critical cases, complaints against an HOD or a member of senior management (Dean, Director, Registrar…), and cases escalated to the Senior Review Panel. The Registrar handles every case, including all the others. An appeal, overdue deadline or raised priority on a high-profile case brings it back to the VC's attention.
- A case is re-checked whenever its priority, status, appeal or outcome changes, so it can reach the VC later. The Registrar can also forward any case to the VC by hand.
- The VC has a dashboard (cases needing attention, overdue cases, appeals, hotspots, committee workload) and can mark a case reviewed and send remarks to the Registrar. The VC doesn't change the case — the Registrar acts on the remarks.
- The complainant only sees a neutral line in the timeline ("Case forwarded to the Office of the Vice Chancellor for oversight"); the reasons and remarks stay private.

Help & contacts:
- Counselling centre (separate from reporting, confidential support): ${institution.counsellingContact}
- HRS support email: ${institution.supportEmail}

=== COMMITTEE GUIDELINES (for committee members) ===
${guidelineText || "(not available)"}

=== COMMITTEE FAQ ===
${faqText || "(not available)"}`;

  knowledgeCache = { value: prompt, expires: Date.now() + KNOWLEDGE_TTL_MS };
  return prompt;
}

/** Per-request context about who is chatting (never includes case descriptions or evidence). */
async function getUserContext(user) {
  if (!user) {
    return "=== CURRENT USER ===\nNot signed in. They need an account to file or track a report ([[CTA:register]]), but can ask anything here.";
  }

  const firstName = String(user.name || "").split(" ")[0];
  const lines = [`=== CURRENT USER ===`, `Signed in as a ${user.role}${firstName ? ` named ${firstName}` : ""}.`];

  if (REPORTER_ROLES.includes(user.role)) {
    const cases = await Complaint.find({ "filedBy.user": user.id })
      .sort({ dateFiled: -1 })
      .limit(10)
      .select("caseId category status dateFiled deadline committee decisionDate appeal.filed outcome")
      .lean()
      .catch(() => []);

    if (cases.length === 0) {
      lines.push("They have no reports filed under their name (anonymous reports are never linked to an account).");
    } else {
      lines.push("Their own (non-anonymous) reports — you may discuss these with them:");
      for (const c of cases) {
        const d = (v) => (v ? new Date(v).toISOString().slice(0, 10) : "—");
        lines.push(
          `- ${c.caseId}: ${c.category}; status "${c.status}"; filed ${d(c.dateFiled)}; deadline ${d(c.deadline)}; ` +
            `committee: ${c.committee}` +
            (c.decisionDate ? `; decision date ${d(c.decisionDate)}` : "") +
            (c.outcome ? `; outcome: ${c.outcome}` : "") +
            (c.appeal?.filed ? "; appeal filed" : "")
        );
      }
    }
  } else if (user.role === ROLES.ADMIN) {
    lines.push("They are the Registrar, who administers HRS UOK — you can explain the Registrar's workflows (triage, forming committees, case assignment, users, settings, acting on the Vice Chancellor's remarks).");
  } else if (user.role === ROLES.COMMITTEE_MEMBER) {
    lines.push("They are a Committee member — the committee guidelines and FAQ above are especially relevant.");
  } else if (user.role === ROLES.VC) {
    lines.push("They are the Vice Chancellor — explain the VC dashboard, why high-profile cases are forwarded to them, and how remarks reach the Registrar.");
  }
  return lines.join("\n");
}

/** Keeps the last few turns, trimmed, in the alternating shape the API expects. */
function sanitizeHistory(history) {
  if (!Array.isArray(history)) return [];
  const turns = history
    .slice(-10)
    .map((h) => ({
      role: h?.role === "assistant" || h?.role === "bot" ? "assistant" : "user",
      content: String(h?.content ?? h?.text ?? "").trim().slice(0, 1500),
    }))
    .filter((h) => h.content);

  // Merge consecutive same-role turns and make sure we start with the user.
  const merged = [];
  for (const t of turns) {
    const last = merged[merged.length - 1];
    if (last && last.role === t.role) last.content += `\n${t.content}`;
    else merged.push({ ...t });
  }
  while (merged.length && merged[0].role !== "user") merged.shift();
  return merged;
}

/** Strips formatting tags + stray markdown and maps them to {tone, cta}. */
function parseModelReply(raw) {
  let text = raw;
  let cta;
  let tone = "default";

  const ctaMatch = text.match(/\[\[CTA:([a-z-]+)\]\]/i);
  if (ctaMatch && CTA_MAP[ctaMatch[1].toLowerCase()]) cta = CTA_MAP[ctaMatch[1].toLowerCase()];
  if (/\[\[TONE:crisis\]\]/i.test(text)) tone = "crisis";

  text = text
    .replace(/\[\[(CTA|TONE):[^\]]*\]\]/gi, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^[ \t]*[-*][ \t]+/gm, "• ") // [ \t] not \s, so a blank line before a list is kept
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const reply = { tone, text };
  if (cta) reply.cta = cta;
  return reply;
}

// =======================================================================
// Detailed built-in answers — used when Gemini isn't configured or is
// unavailable, so the chatbot still answers the common questions fully.
// Each topic: a pattern (English, Roman Urdu and Urdu keywords) and a
// builder that writes the answer from live settings. First match wins, so
// the more specific topics come first.
// =======================================================================

const BUILT_IN_TOPICS = [
  {
    re: /\b(anonym\w*|identity|identify|my name|gumnam|naam|secret|hide)\b|گمنام/i,
    build: () => ({
      text:
        "Yes — you can report anonymously. On step 1 of \"File a report\", choose to report anonymously.\n\n" +
        "What that means:\n" +
        "- Your identity is not stored with the case and is never revealed to anyone — not the respondent, not the committee, and not even the Registrar.\n" +
        "- Because the case isn't linked to your account, it won't appear under \"My reports\" and the committee can't message you. (You can still attach evidence when you file.)\n\n" +
        "If you report with your name instead, it is still confidential: only the Registrar and the inquiry committee handling the case see who filed it, the respondent's name is withheld from general view until the investigation formally starts, and you can track the case and reply to the committee from your dashboard.",
      cta: CTA_MAP["file-report"],
    }),
  },
  {
    re: /\b(evidence|proof|screenshot|photo|picture|recording|video|audio|upload|attach\w*|saboot|suboot)\b|ثبوت/i,
    build: () => ({
      text:
        "You can attach evidence on step 3 of \"File a report\". It's optional — you can file without it.\n\n" +
        "Accepted files: photos and screenshots (JPG, PNG, GIF, WEBP, HEIC), PDFs, Word documents, text files, and audio or video recordings — up to 25 MB each, 10 files at a time.\n\n" +
        "How it's protected:\n- Every file is encrypted before it is stored.\n- Only the Registrar and the inquiry committee can open it; every view is logged.\n- The respondent never sees your files.\n\n" +
        "Tip: keep the originals, and make sure screenshots show dates and the sender's name or number.",
      cta: CTA_MAP["file-report"],
    }),
  },
  {
    re: /\b(appeal|disagree with (the )?(decision|outcome)|not happy|unfair|apeel)\b/i,
    build: ({ sla }) => ({
      text:
        `If you disagree with the committee's decision, you can appeal within ${sla.appealDays} days of the written decision.\n\n` +
        "How:\n1. Open \"My reports\" and select the case.\n2. Choose to file an appeal and explain your grounds.\n\n" +
        "The appeal goes to the Senior Review Panel — a different, more senior reviewer than the committee that decided your case — and the case status changes to \"Appeal in review\". Either party (you or the respondent) can appeal. Appeals filed after the deadline can't be considered.",
      cta: CTA_MAP["my-reports"],
    }),
  },
  {
    re: /\b(witness\w*|gawah)\b/i,
    build: () => ({
      text:
        "If someone saw what happened, mention them in step 2 of the report. The inquiry committee can then send that witness a private, single-use link to write a statement — the witness doesn't need an account.\n\n" +
        "The witness only sees the case reference and the committee's note — never your complaint or your identity. Statements go only to the committee and the Registrar.",
    }),
  },
  {
    re: /\b(message|contact me|reply|inbox)\b/i,
    build: () => ({
      text:
        "The inquiry committee may message you through the portal — for example to ask for more information or to give a hearing date. You'll get an email saying there is a new message (the email never contains the message itself).\n\n" +
        "Read and reply under \"Messages\" in your sidebar. If you turned off \"Allow the committee to contact me directly\" in Settings, messages are passed to you through the Registrar instead. Anonymous reports can't be messaged.",
    }),
  },
  {
    re: /\b(retaliat\w*|revenge|threat\w*|badla)\b/i,
    build: () => ({
      text:
        "Retaliation — punishing or threatening someone because they complained or acted as a witness — is a separate, serious violation of the policy.\n\n" +
        "If it happens to you, report it straight away (choose the \"Retaliation\" category) and mention the earlier case reference. The committee can put protective measures in place, such as moving supervision or grading to someone else or freezing an adverse decision while the inquiry runs.",
      cta: CTA_MAP["file-report"],
    }),
  },
  {
    re: /\b(false|fake|lie|wrong(ly)? accus\w*)\b/i,
    build: () => ({
      text:
        "Reports must be made in good faith. Knowingly filing a false report is itself a violation of the policy.\n\n" +
        "That's different from a report that can't be proven: if the committee finds no violation on the evidence available, the complainant is not punished for having reported honestly.",
    }),
  },
  {
    re: /\b(counsel\w*|talk to (someone|somebody)|depress\w*|stress\w*|scared|afraid|upset|urgent|need help|madad)\b|مدد/i,
    build: ({ institution }) => ({
      text:
        `The UOK counselling centre offers confidential support, separate from the reporting process: ${institution.counsellingContact}. You don't need to file a report to talk to them.\n\n` +
        "When you file a report you can also tick an option asking the counselling centre to reach out to you. If you are ever in immediate danger, contact campus security or emergency services right away.",
    }),
  },
  {
    re: /\b(log ?in|sign ?in|otp|code|password|forgot)\b/i,
    build: ({ institution }) => ({
      text:
        "To sign in, enter your university email (or registration number) and your password on the login page, then choose Sign in.\n\n" +
        "The 6-digit one-time code (OTP) is only used when you create an account: it's sent to your email to confirm it. If that code expired, start the registration again to get a new one. If you forgot your password, use \"Forgot password\" on the login page to reset it by email. " +
        `If you're still stuck, contact ${institution.supportEmail}.`,
    }),
  },
  {
    re: /\b(register|sign ?up|account|create|join)\b/i,
    build: () => ({
      text:
        "To create an account, open Register and choose your role:\n\n" +
        "- Students register with their university registration number.\n" +
        "- Faculty register with their @uok.edu.pk email.\n" +
        "- HODs use their @hod.uok.edu.pk email.\n" +
        "- Inquiry committee members use their @committee.uok.edu.pk email.\n\n" +
        "You'll confirm your email with a one-time code. After that you can file reports, track them, and receive messages from the committee.",
      cta: CTA_MAP.register,
    }),
  },
  {
    re: /\b(vice[- ]?chancellor|vc|registrar|forwarded|forwarding|senior offices?)\b/i,
    build: () => ({
      text:
        "The Registrar runs HRS UOK and handles every case. High-profile (sensitive) complaints are also forwarded to the Vice Chancellor:\n\n" +
        "1. Every complaint gets a sensitivity score from its category, who it is against (an HOD or faculty member), serious signals in the description (such as sexual misconduct, threats, blackmail, self-harm, stalking or a minor) and its priority. It is rated Critical, Sensitive or Standard.\n" +
        "2. High-profile means: a Critical case, a complaint against an HOD or a member of senior management, or a case escalated to the Senior Review Panel. These go to the Vice Chancellor.\n" +
        "3. If a high-profile case is later appealed, becomes overdue or gets a higher priority, it comes back to the Vice Chancellor's attention.\n" +
        "4. A case is checked again whenever its priority, status, appeal or outcome changes, so it can reach the Vice Chancellor later. The Registrar can also forward a case by hand.\n\n" +
        "The Vice Chancellor oversees the case and sends directions to the Registrar; the inquiry committee still investigates and decides. Your timeline only shows that the case was forwarded for oversight — the reasons stay private.",
    }),
  },
  {
    re: /\b(who decides|decision|decide[sd]?|committee|panel|vote|agree|disagree|ai (agent|suggest\w*)|suggested solution|faisla)\b/i,
    build: ({ sla }) => ({
      text:
        "Your case is decided by an inquiry committee, with help from an AI-suggested solution:\n\n" +
        "1. The Registrar reviews (triages) your report and assigns it to an inquiry committee. Every committee has at least 3 members, including a Chairperson.\n" +
        "2. The system's AI agent prepares a suggested solution: a neutral summary, how serious the case is, the policy points that apply, steps for the investigation, measures to protect you in the meantime, and a proposed resolution.\n" +
        "3. The case goes to 3 members of the committee. Each one gets their own PDF copy of the suggestion and must agree or disagree. Anyone who disagrees has to explain why.\n" +
        "   The AI agent examines all the evidence itself (photos, PDFs, documents, audio and video), witness statements and your replies to the committee, and follows the HEC Policy on Protection Against Harassment (Revised 2025) and the AJK Protection against Harassment Act 2014.\n" +
        "4. If anyone disagrees, the AI agent checks their reason against the evidence and the rules. Valid reasons are added to the proposal and all 3 members vote again; the Registrar or the Chairperson can still accept a reason the AI rejected.\n" +
        "5. The final decision is recorded only when all 3 members agree.\n\n" +
        `The AI never decides on its own — the committee members do. Both sides are heard separately, and the decision is made on the balance of probabilities. If you disagree with the outcome, you can appeal within ${sla.appealDays} days to the Senior Review Panel.`,
    }),
  },
  {
    needsCases: true,
    re: /\b(status|track|progress|my (case|report|complaint)s?|update|where is|kya hua)\b/i,
    build: ({ cases, signedIn }) => {
      if (cases?.length) {
        const lines = cases.map((c) => `- ${c.caseId} (${c.category}): ${c.status}${c.status === "Resolved" ? "" : `, deadline ${new Date(c.deadline).toISOString().slice(0, 10)}`}`);
        return {
          text: `Here are the reports filed under your name:\n${lines.join("\n")}\n\nOpen \"My reports\" to see each case's full timeline, documents and any messages from the committee.`,
          cta: CTA_MAP["my-reports"],
        };
      }
      return {
        text: signedIn
          ? "You don't have any reports filed under your name. (Anonymous reports are never linked to an account, so they can't be tracked from it.)\n\nWhen you file with your name, \"My reports\" shows the status, the full timeline, the deadline, and messages from the committee."
          : "Sign in and open \"My reports\" to see each case's status, timeline, deadline and any messages from the committee. Anonymous reports can't be tracked from an account, because they aren't linked to one.",
        cta: signedIn ? CTA_MAP["my-reports"] : CTA_MAP.register,
      };
    },
  },
  {
    re: /\b(how long|deadline|days?|time ?line|timeframe|kitne din|kab tak|overdue|late)\b/i,
    build: ({ sla }) => ({
      text:
        `The investigation must be finished within ${sla.investigationDays} days of the date you file.\n\n` +
        `- Reminders go to the committee ${sla.reminderDays} days before the deadline.\n` +
        "- If the deadline passes, the case is automatically flagged \"Overdue\" so it can be escalated.\n" +
        `- After the written decision, either party has ${sla.appealDays} days to appeal to the Senior Review Panel.\n\n` +
        "You can see your case's deadline and every update on its page under \"My reports\".",
    }),
  },
  {
    re: /\b(after (i )?(file|submit|report)|what happens|next step|process|stages?|pending review|under investigation|resolved)\b/i,
    build: ({ sla }) => ({
      text:
        "After you file, your case moves through these stages:\n\n" +
        "1. Pending review — it's logged and you get a case reference (like HRS-2026-0128). The Registrar checks it and assigns an inquiry committee.\n" +
        "2. Under investigation — 3 members of the committee review the case and an AI-suggested solution, look at the evidence, and hear both sides separately. They may message you through the portal or ask witnesses for statements.\n" +
        "3. Resolved — the decision is recorded once all 3 members agree. Outcomes range from mediation and counselling to a formal sanction, or referral to the Senior Review Panel.\n\n" +
        `Time limits: the investigation must finish within ${sla.investigationDays} days of filing; after the decision you have ${sla.appealDays} days to appeal.`,
      cta: CTA_MAP["my-reports"],
    }),
  },
  {
    re: /\b(what is harassment|harassment (mean|means|meaning|definition)|types? of harassment|kya hai|categor\w*)\b/i,
    build: ({ categories, institution }) => ({
      text:
        `Harassment is unwelcome conduct that humiliates, intimidates or offends someone, or makes their study or work environment hostile. The ${institution.policyReference} covers students, faculty and staff, whoever the other person is.\n\n` +
        "Common forms include:\n- verbal abuse, insults or demeaning remarks\n- unwanted messages or contact online\n- unwanted physical contact\n- academic coercion — e.g. making grades, approvals or supervision conditional on something personal\n- discrimination\n- retaliation against someone who complained or was a witness\n\n" +
        `In this system you'll choose one of these categories: ${categories.join(", ")}. If you're not sure which fits, choose the closest one — the committee looks at what happened, not the label.`,
    }),
  },
  {
    re: /\b(file|report|complain\w*|submit|shikayat|darj|kaise)\b|شکایت/i,
    build: ({ categories }) => ({
      text:
        "Filing a report takes under ten minutes, and you can save a draft and come back to it. Go to \"File a report\" from your dashboard:\n\n" +
        "1. Category and who it's about — choose to report with your name or anonymously, pick the type of incident, and the respondent's role and department.\n" +
        "2. Incident details — the date, the place and what happened (at least 20 characters). You can mention witnesses and ask the counselling centre to contact you.\n" +
        "3. Evidence (optional) — photos, screenshots, documents or recordings, up to 25 MB each. Files are encrypted.\n" +
        "4. Review and submit — check everything is accurate. Knowingly filing a false report is itself a policy violation.\n\n" +
        `You'll get a case reference straight away. Categories you can choose: ${categories.join(", ")}.`,
      cta: CTA_MAP["file-report"],
    }),
  },
  {
    re: /\b(department|faculty list|which departments)\b/i,
    build: ({ departments }) => ({ text: `The system covers these departments: ${departments.join(", ")}.\n\nWhen you file, choose the department where the incident happened or where the respondent works.` }),
  },
  {
    re: /\b(policy|hec|rule|law|legal|qanoon)\b/i,
    build: ({ sla, institution }) => ({
      text:
        `The system follows the ${institution.policyReference}. The key rules:\n\n` +
        "- Anyone — student, faculty or staff — can report harassment by a fellow student, faculty member, HOD, staff member or visiting lecturer.\n" +
        "- Each case is investigated by an inquiry committee of at least 3 members with a Chairperson.\n" +
        `- The investigation must finish within ${sla.investigationDays} days of filing; overdue cases are escalated.\n` +
        `- Either party can appeal within ${sla.appealDays} days of the written decision, to the Senior Review Panel.\n` +
        "- The complainant's identity is kept confidential (and fully hidden if anonymous), and retaliation is a separate violation.\n\n" +
        "This is general guidance, not legal advice.",
    }),
  },
  {
    re: /\b(contact|email|phone|office|support team)\b/i,
    build: ({ institution }) => ({ text: `HRS support: ${institution.supportEmail}\nCounselling centre (confidential support): ${institution.counsellingContact}` }),
  },
  {
    re: /\b(hi|hello|hey|salam|assalam\w*|aoa|good (morning|afternoon|evening))\b|السلام/i,
    build: () => ({
      text:
        "Hello, and welcome. I'm the Harassment Reporting System assistant for the University of Kotli.\n\n" +
        "I can explain:\n- how to file a report (with your name or anonymously)\n- what happens after you file, and how long each step takes\n- how the inquiry committee decides, and how to appeal\n- how your identity and evidence are protected\n\nWhat would you like to know?",
    }),
  },
  {
    re: /\b(thanks?|thank you|shukriya|jazak\w*|bye|goodbye|allah hafiz|khuda hafiz)\b/i,
    build: () => ({ text: "You're welcome. If anything else comes up — about reporting, your case, or just needing someone to talk to — I'm here." }),
  },
];

/** The detailed built-in answer for a message, or the original keyword reply if no topic matches. */
async function builtInReply(rawText, user) {
  const text = String(rawText || "");
  if (CRISIS_PATTERN.test(text) || EXTENDED_CRISIS_PATTERN.test(text)) return replyFor(text);

  const topic = BUILT_IN_TOPICS.find((t) => t.re.test(text));
  if (!topic) {
    const fallback = await replyFor(text);
    if (/^I can help explain/.test(fallback.text)) {
      fallback.text =
        "I'm not sure I understood — could you put it another way? I can explain in detail:\n" +
        "- how to file a report, with your name or anonymously\n- what happens after filing, and the time limits\n- how the committee decides, and how to appeal\n- how evidence and your identity are protected\n- where to get support\n\n" +
        "(For questions outside the reporting system, the full AI assistant needs to be switched on by the administrator.)";
    }
    return fallback;
  }

  const settings = await settingsService.getSettings();
  let cases = null;
  if (topic.needsCases && user && REPORTER_ROLES.includes(user.role)) {
    cases = await Complaint.find({ "filedBy.user": user.id }).sort({ dateFiled: -1 }).limit(10).select("caseId category status deadline").lean().catch(() => []);
  }
  const reply = topic.build({ ...settings, cases, signedIn: Boolean(user) });
  return { tone: "default", ...reply };
}

/**
 * Main entry point for /api/assistant/messages.
 * @param {{ message: string, history?: Array<{role,content}>, user?: {id,role,name} }} args
 */
async function smartReply({ message, history, user }) {
  const text = String(message || "").trim();

  // Safety first: never depend on an external API for a crisis response.
  if (CRISIS_PATTERN.test(text) || EXTENDED_CRISIS_PATTERN.test(text)) {
    const { institution } = await settingsService.getSettings();
    return crisisResponse(institution.counsellingContact);
  }

  if (!llm.isEnabled()) return builtInReply(text, user);

  try {
    const [knowledge, userContext] = await Promise.all([getKnowledgePrompt(), getUserContext(user)]);
    const messages = [...sanitizeHistory(history), { role: "user", content: text }];
    // If history ended on a user turn (e.g. a previous failed send), merge.
    const finalMessages = sanitizeHistory(messages);

    const raw = await llm.complete({ system: `${knowledge}\n\n${userContext}`, messages: finalMessages });
    return parseModelReply(raw);
  } catch (err) {
    logger.warn(`AI assistant unavailable, using built-in answers: ${err.message}`);
    return builtInReply(text, user);
  }
}

module.exports = {
  replyFor,
  builtInReply,
  smartReply,
  // exported for tests
  _internal: { sanitizeHistory, parseModelReply, getKnowledgePrompt, getUserContext, EXTENDED_CRISIS_PATTERN, BUILT_IN_TOPICS },
};
