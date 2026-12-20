// -----------------------------------------------------------------------
// AI case-solution agent.
//
// For every case it suggests a solution: a neutral summary, severity,
// the policy points that apply, investigation steps, interim protective
// measures, a proposed resolution and a recommended finding. The inquiry
// committee then agrees or disagrees with it (committeeReview.service.js).
//
//  * Gemini (GEMINI_SOLUTION_MODEL) is tried first, then the lighter chat
//    model, then the built-in HEC policy rules — so a suggestion is always
//    produced, even with no API key, an exhausted quota, or no internet.
//  * Privacy: only what the committee needs is sent to Gemini — category,
//    department, the respondent's ROLE, dates, evidence labels, timeline
//    notes and the description with e-mail addresses, phone numbers and
//    registration numbers masked. The complainant's identity and the
//    respondent's name are never sent.
// -----------------------------------------------------------------------

const CaseSolution = require("../models/CaseSolution");
const Complaint = require("../models/Complaint");
const AppError = require("../utils/AppError");
const logger = require("../utils/logger");
const audit = require("./audit.service");
const llm = require("./llm.service");
const settingsService = require("./settings.service");
const hecPolicy = require("../utils/hecPolicy");
const env = require("../config/env");
const { PRIORITY } = require("../config/constants");

const OUTCOMES = ["upheld", "no_violation", "escalate"];
const OUTCOME_LABELS = {
  upheld: "Complaint upheld",
  no_violation: "No violation found",
  escalate: "Escalate to the Senior Review Panel",
};
const SEVERITIES = ["Low", "Medium", "High"];

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------

/** Masks contact details and registration numbers before text leaves the server. */
function maskPersonalData(text) {
  return String(text || "")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email removed]")
    .replace(/\bUOK-[A-Z]{2,6}-\d{2}-\d{2,4}\b/gi, "[registration no. removed]")
    // Phone numbers: 10+ digits (a date such as 2026-09-11 has only 8, so it stays).
    .replace(/\+?\d[\d\s-]{8,}\d/g, (m) => (m.replace(/\D/g, "").length >= 10 ? "[phone removed]" : m));
}

const clip = (s, max = 2500) => String(s ?? "").trim().slice(0, max);
const clipList = (arr, maxItems = 10, maxLen = 600) =>
  (Array.isArray(arr) ? arr : [])
    .map((x) => clip(typeof x === "string" ? x : x?.text || JSON.stringify(x), maxLen))
    .filter(Boolean)
    .slice(0, maxItems);

/** Coerces whatever the model returned into a clean, complete solution. */
function sanitizeContent(raw, fallback = {}) {
  const r = raw && typeof raw === "object" ? raw : {};
  const severity = SEVERITIES.find((s) => s.toLowerCase() === String(r.severity || "").toLowerCase()) || fallback.severity || "Medium";
  const outcomeRaw = String(r.recommendedOutcome || "").toLowerCase().replace(/[\s-]+/g, "_");
  const recommendedOutcome = OUTCOMES.includes(outcomeRaw) ? outcomeRaw : fallback.recommendedOutcome || "upheld";
  const content = {
    summary: clip(r.summary) || fallback.summary || "",
    severity,
    severityReason: clip(r.severityReason, 1200) || fallback.severityReason || "",
    policyBasis: clipList(r.policyBasis),
    investigationSteps: clipList(r.investigationSteps),
    interimMeasures: clipList(r.interimMeasures),
    proposedResolution: clip(r.proposedResolution, 4000) || fallback.proposedResolution || "",
    recommendedOutcome,
    outcomeRationale: clip(r.outcomeRationale, 2000) || fallback.outcomeRationale || "",
    recommendedActions: clipList(r.recommendedActions),
    cautions: clipList(r.cautions),
  };
  if (r.revisionSummary) content.revisionSummary = clip(r.revisionSummary, 1500);
  Object.assign(content, sanitizeExtras(r, fallback)); // evidence assessment, penalty, panel … (see below)
  if (!content.proposedResolution) throw new Error("The AI reply had no proposed resolution.");
  return content;
}

function evidenceLines(complaint) {
  return (complaint.evidence || []).map((e) => {
    const kind = e.fileId ? ` (uploaded ${String(e.mimeType || "file").split("/")[0]})` : " (described, no file)";
    return `${e.label}${kind}`;
  });
}

function caseFacts(complaint, sla) {
  const d = (v) => (v ? new Date(v).toISOString().slice(0, 10) : "—");
  const left = hecPolicy.daysBetween(new Date(), complaint.deadline);
  return [
    `Case reference: ${complaint.caseId}`,
    `Category: ${complaint.category}`,
    `Department: ${complaint.department}`,
    `Respondent's role: ${complaint.filedAgainst?.role || "not stated"}`,
    `Reported anonymously: ${complaint.filedBy?.anonymous ? "yes" : "no"}`,
    `Priority set by the Registrar: ${complaint.priority}`,
    `Status: ${complaint.status}`,
    `Inquiry committee: ${complaint.committee}`,
    `Filed: ${d(complaint.dateFiled)} · Deadline: ${d(complaint.deadline)} (${left < 0 ? `${Math.abs(left)} days overdue` : `${left} days left`} of the ${sla.investigationDays}-day window)`,
    `Evidence on file (${(complaint.evidence || []).length}):`,
    ...(evidenceLines(complaint).map((l) => `  - ${l}`) || []),
    `Case timeline:`,
    ...(complaint.timeline || []).slice(-12).map((t) => `  - ${d(t.date)} · ${maskPersonalData(t.note)}`),
    ``,
    `Complaint description (contact details masked):`,
    maskPersonalData(complaint.description),
  ].join("\n");
}

// ---------------------------------------------------------------------
// Built-in HEC policy rules (no API key / API unavailable)
// ---------------------------------------------------------------------

const CATEGORY_RULES = {
  "Verbal harassment": {
    steps: ["Take a detailed written statement from the complainant (dates, places, exact words used, frequency).", "Identify and invite witnesses who were present (class/lab peers, staff) using the witness links."],
    interim: ["Remind the respondent in writing of the code of conduct and that retaliation is prohibited."],
    actions: ["Written warning placed on the respondent's record.", "Mandatory anti-harassment / sensitivity training.", "Written apology to the complainant if they wish to receive one."],
  },
  "Academic coercion": {
    steps: ["Collect the academic records involved (proposal approvals, grades, supervision logs) and check them for unexplained changes.", "Interview the respondent about the conditions attached to the academic decision."],
    interim: ["Move supervision, grading or approval of the complainant's work to another faculty member until the inquiry ends.", "Freeze any adverse academic decision about the complainant pending the inquiry."],
    actions: ["Independent re-evaluation of the affected academic work.", "Removal of the respondent from supervising or assessing the complainant.", "Formal disciplinary proceedings for misuse of academic authority."],
  },
  "Online / messaging": {
    steps: ["Preserve the messages: obtain screenshots/exports with visible dates and sender IDs, and confirm the account belongs to the respondent.", "Check whether the messages continued after the complainant asked the sender to stop."],
    interim: ["Direct the respondent in writing to stop all contact with the complainant on every platform.", "Advise the complainant how to block and report the account while keeping copies of the evidence."],
    actions: ["Written warning and a no-contact directive.", "Removal from shared class groups/channels where the conduct happened.", "Digital-conduct awareness session."],
  },
  "Physical conduct": {
    steps: ["Record the complainant's account as early as possible and note any injury or medical report.", "Check CCTV, access logs and witnesses for the time and place described."],
    interim: ["Issue a no-contact directive and change timetables/rooms so the parties do not meet.", "Inform campus security and offer the complainant immediate counselling support."],
    actions: ["Major penalty proceedings (suspension or termination/expulsion) if substantiated.", "Referral to the police where the conduct may be a criminal offence, with the complainant's consent."],
  },
  Retaliation: {
    steps: ["Compare the decisions affecting the complainant before and after they raised their concern (dates, who decided, stated reasons).", "Ask the respondent to justify each adverse decision with documents."],
    interim: ["Suspend or reverse the adverse decision (duties, hours, grades) until the inquiry ends.", "Remove the respondent from any decision-making about the complainant."],
    actions: ["Reversal of the retaliatory decision and restoration of what was lost.", "Disciplinary action — retaliation is a separate, serious violation of the policy."],
  },
  Discrimination: {
    steps: ["Identify comparable students/staff who were treated differently and the stated reasons.", "Collect the policies, rosters or decisions involved."],
    interim: ["Ensure the complainant has equal access to classes, facilities and opportunities during the inquiry."],
    actions: ["Correction of the discriminatory decision.", "Written warning and equality/diversity training."],
  },
  Other: {
    steps: ["Clarify with the complainant (through the Registrar if anonymous) exactly which conduct they are reporting.", "Confirm the matter falls within the scope of the harassment policy before a full hearing."],
    interim: ["Apply proportionate interim measures if the complainant feels unsafe."],
    actions: ["Proportionate corrective action depending on the conduct established."],
  },
};

function rulesSolution(complaint, sla, institution, { objections = [], previous = null, instructions = "" } = {}) {
  const rules = CATEGORY_RULES[complaint.category] || CATEGORY_RULES.Other;
  const role = complaint.filedAgainst?.role || "respondent";
  const evidenceCount = (complaint.evidence || []).length;
  const senior = /hod|head/i.test(role);
  const serious = ["Physical conduct", "Retaliation", "Academic coercion"].includes(complaint.category);

  const severity = complaint.priority === PRIORITY.HIGH || serious || senior ? "High" : complaint.priority === PRIORITY.LOW && complaint.category === "Other" ? "Low" : "Medium";

  let recommendedOutcome = senior || (complaint.category === "Retaliation" && /faculty|hod/i.test(role)) ? "escalate" : evidenceCount > 0 ? "upheld" : "no_violation";

  // Offline revision: follow the direction the members' objections point in.
  const objectionText = objections.map((o) => o.reason).join(" ").toLowerCase() + " " + String(instructions).toLowerCase();
  // "not escalated" / "instead of escalating" point the other way.
  const againstEscalation = /\b(not|no|don'?t|shouldn'?t|instead of|rather than)\s+(be\s+)?(escalat|refer)/.test(objectionText);
  if (!againstEscalation && /escalat|senior review|senior panel/.test(objectionText)) recommendedOutcome = "escalate";
  else if (/no violation|not proven|insufficient|no evidence|not substantiated|dismiss/.test(objectionText)) recommendedOutcome = "no_violation";
  else if (/upheld|uphold|proven|substantiated|stronger|sanction|penalt/.test(objectionText)) recommendedOutcome = "upheld";

  const rationale = {
    escalate: senior
      ? `The respondent is a ${role}. Under the committee guidelines, cases involving HODs or senior faculty should be referred to the Senior Review Panel so the inquiry stays independent of the department's line management.`
      : `The allegation is of ${complaint.category.toLowerCase()} by someone with authority over the complainant, which the guidelines say should be decided by the Senior Review Panel.`,
    upheld: `${evidenceCount} item${evidenceCount === 1 ? "" : "s"} of evidence ${evidenceCount === 1 ? "is" : "are"} on file in support of the complaint. If the hearing confirms the account given, it is more likely than not that the conduct occurred (balance of probabilities), so the complaint should be upheld.`,
    no_violation: "No supporting evidence is on file yet. Unless the hearing or witness statements corroborate the complainant's account, a violation cannot be established on the balance of probabilities. If corroboration is found, this proposal should be revised to 'upheld'.",
  }[recommendedOutcome];

  const actions = {
    no_violation: ["Close the case with no finding against the respondent, keeping the record confidential.", "Remind both parties that retaliation is prohibited.", "Offer the complainant counselling support regardless of the outcome."],
    escalate: ["Refer the full case file and evidence to the Senior Review Panel.", "Keep the interim measures in place until the Panel decides.", `If the Panel upholds the complaint, it should consider: ${rules.actions.join(" ").replace(/\.\s*/g, "; ").replace(/;\s*$/, "")}.`],
    upheld: rules.actions,
  }[recommendedOutcome];

  const resolution = {
    upheld: `Uphold the complaint. ${rules.actions[0]} ${rules.actions[1] || ""} Keep the interim measures in place, offer the complainant counselling through the counselling centre (${institution.counsellingContact}), and monitor for retaliation for at least one semester. Communicate the written decision to both parties, with their ${sla.appealDays}-day right of appeal.`,
    no_violation: `Record that a violation has not been established on the information available. Close the case without a finding against the respondent, keep the record confidential, offer the complainant counselling (${institution.counsellingContact}), and remind both parties that retaliation is prohibited. Communicate the written decision to both parties, with their ${sla.appealDays}-day right of appeal.`,
    escalate: `Refer the case to the Senior Review Panel for decision. Keep the interim measures in place until the Panel decides, hand over the full case file and evidence, and inform the complainant (through the portal) that the case has been escalated, without disclosing details to the department.`,
  }[recommendedOutcome].replace(/\s+/g, " ").trim();

  const content = {
    summary: `${/^[aeiou]/i.test(complaint.category) ? "An" : "A"} ${complaint.category.toLowerCase()} complaint from the ${complaint.department} department against a ${role.toLowerCase()}${complaint.filedBy?.anonymous ? ", reported anonymously" : ""}. ${evidenceCount ? `${evidenceCount} evidence item${evidenceCount === 1 ? " is" : "s are"} on file.` : "No evidence is on file yet."} The case is "${complaint.status}" with ${complaint.committee}.`,
    severity,
    severityReason:
      severity === "High"
        ? `Rated high because ${[complaint.priority === PRIORITY.HIGH && "the Registrar set high priority", serious && `${complaint.category.toLowerCase()} is among the most serious categories`, senior && `the respondent (${role}) holds authority over others`].filter(Boolean).join(", ")}.`
        : severity === "Low"
        ? "Rated low: low priority and the conduct is not in a serious category, but it still needs a proper inquiry."
        : "Rated medium: the conduct needs a formal inquiry, and nothing on file suggests immediate danger.",
    policyBasis: [
      `${institution.policyReference}, Sec. 4 — a committee of at least 3 members with a Chairperson decides the case.`,
      `Sec. 5 — the inquiry must finish within ${sla.investigationDays} days of filing (deadline ${new Date(complaint.deadline).toISOString().slice(0, 10)}).`,
      `Sec. 6 — either party may appeal within ${sla.appealDays} days of the written decision to the Senior Review Panel.`,
      "Sec. 7 — the complainant's identity stays confidential (fully, if anonymous) and retaliation is a separate violation.",
      `Category: ${complaint.category} — conduct of this kind is covered by the policy's definition of harassment.`,
    ],
    investigationSteps: [
      "Each member confirms they have no conflict of interest with either party (recuse and tell the Registrar if they do).",
      ...rules.steps,
      "Notify the respondent in writing and give at least 3 working days to respond.",
      "Hear both parties separately, keep a written record, and decide on the balance of probabilities.",
    ],
    interimMeasures: [...rules.interim, "Offer the complainant counselling and a support person at hearings."],
    proposedResolution: resolution,
    recommendedOutcome,
    outcomeRationale: rationale,
    recommendedActions: actions,
    cautions: [
      "This suggestion was produced by the system's built-in policy rules from the case record only; the committee must confirm the facts at the hearing.",
      complaint.filedBy?.anonymous ? "The complainant is anonymous — any further questions must go through the Registrar." : "Contact the complainant only through the portal's committee messages.",
      "Do not share the complainant's identity or the case details with the respondent's department.",
    ],
  };

  if (previous || objections.length) {
    const points = objections.map((o) => `${o.name}: ${o.reason}`);
    content.revisionSummary = points.length
      ? `Revised after ${points.length} member${points.length === 1 ? "" : "s"} disagreed. Points addressed — ${points.join(" | ")}${instructions ? ` | Admin/chair instructions: ${instructions}` : ""}`
      : `Revised${instructions ? ` following these instructions: ${instructions}` : "."}`;
    content.cautions.push(...points.map((p) => `Raised in review — ${p}`).slice(0, 5));
  }
  return content;
}

// ---------------------------------------------------------------------
// Gemini
// ---------------------------------------------------------------------

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    summary: { type: "STRING" },
    severity: { type: "STRING", enum: SEVERITIES },
    severityReason: { type: "STRING" },
    policyBasis: { type: "ARRAY", items: { type: "STRING" } },
    investigationSteps: { type: "ARRAY", items: { type: "STRING" } },
    interimMeasures: { type: "ARRAY", items: { type: "STRING" } },
    proposedResolution: { type: "STRING" },
    recommendedOutcome: { type: "STRING", enum: OUTCOMES },
    outcomeRationale: { type: "STRING" },
    recommendedActions: { type: "ARRAY", items: { type: "STRING" } },
    cautions: { type: "ARRAY", items: { type: "STRING" } },
    revisionSummary: { type: "STRING" },
  },
  required: [
    "summary",
    "severity",
    "severityReason",
    "policyBasis",
    "investigationSteps",
    "interimMeasures",
    "proposedResolution",
    "recommendedOutcome",
    "outcomeRationale",
    "recommendedActions",
    "cautions",
  ],
};

function systemPrompt(institution, sla) {
  return `You are the case-analysis agent of the Harassment Reporting System (HRS) of ${institution.name}. You help — never replace — a three-member inquiry committee that decides harassment complaints under the ${institution.policyReference}.

Your job: read one complaint and propose the most appropriate, proportionate SOLUTION for the committee to agree or disagree with.

Rules:
- Be neutral and factual. Call the parties "the complainant" and "the respondent". Never invent facts, names, dates, witnesses or evidence; if something important is missing, say so in "cautions".
- Decide the recommended finding on the balance of probabilities using only what is on file, and say in "outcomeRationale" what evidence would change it. recommendedOutcome must be one of: "upheld" (the conduct more likely than not occurred and breaches the policy), "no_violation" (a violation is not established), "escalate" (refer to the Senior Review Panel — use this for HODs/senior faculty respondents, retaliation by people in authority, or very serious/criminal conduct).
- The proposed resolution must be concrete and proportionate: options range from informal resolution or mediation (only with the complainant's consent and never for serious or physical conduct), counselling, written warning, mandatory training, no-contact directives, changes of supervisor/section, independent re-marking, up to recommending suspension, termination/expulsion or a police referral. Protect the complainant and never shift burdens onto them.
- Interim measures protect the complainant during the inquiry without pre-judging the respondent.
- Respect policy timelines: inquiry within ${sla.investigationDays} days of filing; appeal within ${sla.appealDays} days of the written decision; retaliation is a separate violation; anonymous complainants are only contacted through the Registrar.
- Write formal, clear English (translate any Urdu/Roman Urdu you quote). Each list item is one complete sentence. Keep "proposedResolution" to one paragraph of 3-6 sentences.
- Reply with JSON only, matching the requested fields.`;
}

function userPrompt(complaint, sla, { previous, objections, agreements, instructions }) {
  const parts = [`CASE FILE\n${caseFacts(complaint, sla)}`];
  if (previous) {
    parts.push(
      `PREVIOUS PROPOSAL (round voted on by the committee)\n${JSON.stringify(previous, null, 2)}`,
      `MEMBERS WHO DISAGREED AND WHY\n${objections.length ? objections.map((o) => `- ${o.name}: ${o.reason}`).join("\n") : "- (none)"}`,
      `MEMBERS WHO AGREED${agreements.length ? "" : " (none)"}\n${agreements.map((a) => `- ${a.name}${a.reason ? `: ${a.reason}` : ""}`).join("\n")}`,
      `TASK\nRevise the proposal so it properly addresses every objection while keeping what the agreeing members accepted. Do not ignore an objection; if you cannot accept one, explain why in "revisionSummary". Fill "revisionSummary" with 2-4 sentences on what changed and why.`
    );
  } else {
    parts.push(`TASK\nPropose the solution for this case. Leave "revisionSummary" empty.`);
  }
  if (instructions) parts.push(`ADDITIONAL INSTRUCTIONS FROM THE ADMIN / CHAIRPERSON\n${clip(instructions, 1000)}`);
  return parts.join("\n\n");
}

async function geminiSolution(complaint, sla, institution, opts) {
  const args = { system: systemPrompt(institution, sla), prompt: userPrompt(complaint, sla, opts), schema: RESPONSE_SCHEMA };
  try {
    const { data, model } = await llm.completeJson(args);
    return { content: sanitizeContent(data), model };
  } catch (first) {
    // Quota / outage / bad reply on the main model → try the lighter chat model once.
    if (env.ai.model && env.ai.model !== env.ai.solutionModel) {
      logger.warn(`AI solution (${env.ai.solutionModel}) failed: ${first.message} — trying ${env.ai.model}.`);
      const { data, model } = await llm.completeJson({ ...args, model: env.ai.model, thinkingLevel: env.ai.thinkingLevel, maxTokens: 8192 });
      return { content: sanitizeContent(data), model };
    }
    throw first;
  }
}

// ---------------------------------------------------------------------
// Evidence-based decision under the HEC policy and AJK / Pakistan law
// (the AI examines every file, statement and reply on record)
// ---------------------------------------------------------------------

const law = require("../utils/harassmentLaw");
const aiEvidence = require("./aiEvidence.service");

const SUPPORTS = ["complainant", "respondent", "both", "neither", "unclear"];
const WEIGHTS = ["strong", "moderate", "weak", "none"];
const PENALTY_LEVELS = ["none", "minor", "major"];
const RESPONDENT_TYPES = ["student", "employee", "third_party"];

RESPONSE_SCHEMA.properties.evidenceAssessment = {
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: {
      ref: { type: "STRING" },
      item: { type: "STRING" },
      whatItShows: { type: "STRING" },
      supports: { type: "STRING", enum: SUPPORTS },
      weight: { type: "STRING", enum: WEIGHTS },
    },
    required: ["ref", "whatItShows", "supports", "weight"],
  },
};
RESPONSE_SCHEMA.properties.penalty = {
  type: "OBJECT",
  properties: {
    respondentType: { type: "STRING", enum: RESPONDENT_TYPES },
    level: { type: "STRING", enum: PENALTY_LEVELS },
    measures: { type: "ARRAY", items: { type: "STRING" } },
    legalBasis: { type: "STRING" },
    reasoning: { type: "STRING" },
  },
  required: ["respondentType", "level", "measures", "legalBasis", "reasoning"],
};
RESPONSE_SCHEMA.properties.objectionResponses = {
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: { member: { type: "STRING" }, point: { type: "STRING" }, howAddressed: { type: "STRING" } },
    required: ["member", "point", "howAddressed"],
  },
};
RESPONSE_SCHEMA.required.push("evidenceAssessment", "penalty");

const pick = (list, v, fallback) => (list.includes(String(v || "").toLowerCase()) ? String(v).toLowerCase() : fallback);

/** Cleans the new fields (also keeps them through manual edits). */
function sanitizeExtras(raw, fallback = {}) {
  const r = raw && typeof raw === "object" ? raw : {};
  const out = {};
  const ea = Array.isArray(r.evidenceAssessment) ? r.evidenceAssessment : fallback.evidenceAssessment;
  if (Array.isArray(ea) && ea.length) {
    out.evidenceAssessment = ea.slice(0, 40).map((x) => ({
      ref: clip(x?.ref, 12),
      item: clip(x?.item, 200),
      whatItShows: clip(x?.whatItShows, 1500),
      supports: pick(SUPPORTS, x?.supports, "unclear"),
      weight: pick(WEIGHTS, x?.weight, "weak"),
    }));
  }
  const p = r.penalty && typeof r.penalty === "object" ? r.penalty : fallback.penalty;
  if (p) {
    out.penalty = {
      respondentType: pick(RESPONDENT_TYPES, p.respondentType, "employee"),
      level: pick(PENALTY_LEVELS, p.level, "none"),
      measures: clipList(p.measures, 10, 300),
      legalBasis: clip(p.legalBasis, 600),
      reasoning: clip(p.reasoning, 1500),
    };
  }
  const orr = Array.isArray(r.objectionResponses) ? r.objectionResponses : fallback.objectionResponses;
  if (Array.isArray(orr) && orr.length) {
    out.objectionResponses = orr.slice(0, 12).map((x) => ({ member: clip(x?.member, 120), point: clip(x?.point, 1200), howAddressed: clip(x?.howAddressed, 1500) }));
  }
  // Set by the system, carried through unchanged.
  for (const k of ["evidenceReviewed", "panel", "compositionChecks"]) {
    const v = r[k] !== undefined ? r[k] : fallback[k];
    if (v !== undefined && v !== null) out[k] = JSON.parse(JSON.stringify(v));
  }
  return out;
}

function panelText(panel) {
  if (!panel?.length) return "";
  const checks = law.compositionChecks(panel);
  return [
    "REVIEW PANEL (the inquiry committee members who will agree or disagree and issue this decision):",
    ...panel.map((m, i) => `${i + 1}. ${m.name} — ${[m.designation, m.department].filter(Boolean).join(", ") || "designation not recorded"}; committee role: ${m.committeeRole || "Member"}`),
    "COMPOSITION CHECK (HEC §7.2; AJK Act s.3):",
    ...checks.map((c) => `- ${c.rule}: ${c.status.toUpperCase()} — ${c.detail}`),
  ].join("\n");
}

function decisionInstructions(complaint) {
  const type = law.respondentType(complaint.filedAgainst?.role);
  return `HOW TO DECIDE (these instructions take precedence over anything above that conflicts with them)
- EVIDENCE: The evidence itself is attached — photos/screenshots, PDFs, documents, audio and video (E1, E2 …), witness statements (W1 …), the complainant's replies to the committee (M1 …) and the respondent's written defence (D1), if any. Examine EVERY item before deciding. Weigh the respondent's defence fairly against the complainant's account; if no defence has been received, say so in "cautions" and note whether the inquiry may proceed ex parte (HEC §8.4). In "evidenceAssessment" give one entry per item: "ref"; "item" (its label); "whatItShows" (what it actually contains — describe precisely, translate any Urdu/Roman Urdu, quote short phrases from messages, note dates, and signs of editing or missing context); "supports" (complainant / respondent / both / neither / unclear); "weight" (strong / moderate / weak / none). If an item could not be read, say so with weight "none". Never describe anything that is not in the evidence, and never name people shown in photos — refer to roles.
- FINDING: Apply the APPLICABLE RULES below. First decide whether the conduct falls within HEC §2 and §3. Then decide the finding on the totality of the circumstances (HEC §8.7): is it more likely than not that the conduct occurred, weighing the documents, the witness statements, and the credibility, consistency and context of each account? The absence of documents is not by itself decisive. "outcomeRationale" must refer to the evidence by reference (E1, W1 …).
- LEGAL BASIS: Each "policyBasis" line names the instrument and section and says how it applies to THIS case, e.g. "HEC Policy (Revised 2025) §2.3(d) — repeated messages after being asked to stop amount to stalking."
- PENALTY: The respondent is a ${type.replace("_", " ")} (${complaint.filedAgainst?.role || "role not stated"}). In "penalty" set respondentType "${type}", level "none" (no violation, or the case is escalated and the Senior Review Panel decides), "minor" or "major", and list "measures" ONLY from that respondent type's penalty list (items from its "also available/may be added" list may be added). "legalBasis" cites the sections; "reasoning" explains proportionality: seriousness, the respondent's authority (HEC §2.6), repetition, impact on the complainant, aggravating and mitigating factors.
- CRIMINAL CONDUCT: If the evidence suggests sexual assault, threats of violence, blackmail with images, cyber-stalking or a minor (PPC s.509; PECA 2016 ss.21, 24), say so in "cautions" and add to "recommendedActions" that the complainant is told of the right to report to the police or the cyber-crime authority.
- PANEL: If a REVIEW PANEL is listed, the decision will be issued in those members' names; mention any requirement that is "NOT MET" or must be "CONFIRMED" in "cautions". A member's seniority never changes the finding — only evidence and rules do.
- TIMELINES: Use the legal periods (charges within 3 days, defence within 7 days, findings within 30 days, implementation within 7 days, appeal within ${law.LEGAL_APPEAL_DAYS} days).`;
}

function decisionTask(opts) {
  const parts = [];
  if (opts.previous) {
    const { evidenceReviewed, panel, compositionChecks, ...prev } = opts.previous;
    const objections = opts.objections || [];
    const accepted = objections.filter((o) => o.accepted !== false);
    const rejected = objections.filter((o) => o.accepted === false);
    parts.push(`PREVIOUS PROPOSAL (voted on by the review panel)\n${JSON.stringify(prev, null, 2)}`);
    parts.push(
      `OBJECTIONS TO ADD TO THE DECISION${accepted.length ? "" : " (none)"}\n` +
        accepted
          .map((o) => `- ${o.name}: ${o.reason}${o.acceptedPoints?.length ? `\n  Points accepted on checking: ${o.acceptedPoints.join(" | ")}` : ""}${o.overriddenBy ? `\n  (Accepted by ${o.overriddenBy}.)` : ""}`)
          .join("\n")
    );
    if (rejected.length) {
      parts.push(
        `OBJECTIONS NOT ACCEPTED (already explained to the member — do not apply them)\n${rejected.map((o) => `- ${o.name}: ${o.reason}\n  Why not accepted: ${o.explanation || "—"}`).join("\n")}`
      );
    }
    const partly = objections.filter((o) => o.rejectedPoints?.length && o.accepted !== false);
    if (partly.length) parts.push(`POINTS NOT ACCEPTED WITHIN ACCEPTED OBJECTIONS\n${partly.map((o) => `- ${o.name}: ${o.rejectedPoints.join(" | ")}`).join("\n")}`);
    parts.push(`MEMBERS WHO AGREED${opts.agreements?.length ? "" : " (none)"}\n${(opts.agreements || []).map((a) => `- ${a.name}${a.reason ? `: ${a.reason}` : ""}`).join("\n")}`);
    parts.push(
      `TASK\nRe-examine the evidence where an objection refers to it, then revise the proposal so it fully incorporates every accepted objection point while keeping what the agreeing members accepted. Fill "objectionResponses" with one entry per accepted point (member, the point, exactly how the decision now reflects it). Fill "revisionSummary" with 2-4 sentences on what changed and why.`
    );
  } else {
    parts.push(`TASK\nExamine every evidence item, then propose the decision for this case. Leave "revisionSummary" and "objectionResponses" empty.`);
  }
  if (opts.instructions) parts.push(`ADDITIONAL INSTRUCTIONS FROM THE ADMIN / CHAIRPERSON\n${clip(opts.instructions, 1000)}`);
  return parts.join("\n\n");
}

/** Marks items that couldn't be attached on the attempt that succeeded. */
function reviewedFor(pkg, attempt) {
  const reviewed = JSON.parse(JSON.stringify(pkg.reviewed));
  if (!attempt.dropRisky && !attempt.textOnly) return reviewed;
  const dropped = new Set(
    pkg.parts
      .filter((p) => (p.inlineData || p.fileData) && (attempt.textOnly || ["audio/aac", "audio/webm", "video/mov", "image/heic", "image/heif"].includes(p._mime)))
      .map((p) => p._ref)
  );
  for (const it of reviewed.items) {
    if (dropped.has(it.ref) && it.read) {
      it.read = false;
      it.note = "The AI service didn't accept this file, so it was judged from its label only.";
      reviewed.filesRead -= 1;
    }
  }
  return reviewed;
}

/** Gemini, with the evidence attached. Falls back to fewer attachments, then to the chat model with text only. */
async function geminiDecision(complaint, sla, institution, opts) {
  const pkg = await aiEvidence.buildEvidencePackage(complaint);
  const system = [
    systemPrompt(institution, sla),
    decisionInstructions(complaint),
    law.rulesText({ institutionName: institution.name, configuredAppealDays: sla.appealDays, configuredInvestigationDays: sla.investigationDays }),
  ].join("\n\n");
  const head = [`CASE FILE\n${caseFacts(complaint, sla)}`, panelText(opts.panel), pkg.intro].filter(Boolean).join("\n\n");
  const tail = decisionTask(opts);
  const timeoutMs = aiEvidence.hasMedia(pkg.parts) ? Math.max(env.ai.solutionTimeoutMs, 240000) : env.ai.solutionTimeoutMs;
  const hasFiles = pkg.parts.some((p) => p.inlineData || p.fileData);
  let lastErr;
  try {
    for (const attempt of [{}, { dropRisky: true }, { textOnly: true }]) {
      if ((attempt.dropRisky || attempt.textOnly) && !hasFiles) break;
      const parts = [{ text: head }, ...aiEvidence.finalizeParts(pkg.parts, attempt), { text: tail }];
      try {
        const { data, model } = await llm.completeJsonParts({ system, parts, schema: RESPONSE_SCHEMA, timeoutMs });
        const content = sanitizeContent(data);
        content.evidenceReviewed = reviewedFor(pkg, attempt);
        return { content, model };
      } catch (err) {
        lastErr = err;
        if (err.status !== 400) break; // quota / outage / timeout — retrying with fewer files won't help
        logger.warn(`AI decision for ${complaint.caseId}: ${err.message} — retrying with fewer attachments.`);
      }
    }
    if (env.ai.model && env.ai.model !== env.ai.solutionModel) {
      logger.warn(`AI decision (${env.ai.solutionModel}) failed: ${lastErr?.message} — trying ${env.ai.model} with text only.`);
      const parts = [{ text: head }, ...aiEvidence.finalizeParts(pkg.parts, { textOnly: true }), { text: tail }];
      const { data, model } = await llm.completeJsonParts({ system, parts, schema: RESPONSE_SCHEMA, model: env.ai.model, thinkingLevel: env.ai.thinkingLevel, maxTokens: 8192 });
      const content = sanitizeContent(data);
      content.evidenceReviewed = reviewedFor(pkg, { textOnly: true });
      return { content, model };
    }
    throw lastErr || new Error("Gemini could not produce a decision.");
  } finally {
    await pkg.cleanup();
  }
}

/** The built-in rules (no API key / API down), with the legal sections, allowed penalties and evidence inventory added. */
async function rulesDecision(complaint, sla, institution, opts) {
  const { witness, replies } = await aiEvidence.collectStatements(complaint);
  const augmented = witness.length ? { ...complaint, evidence: [...(complaint.evidence || []), ...witness.map((w) => ({ label: `Witness statement ${w.ref}` }))] } : complaint;
  const content = rulesSolution(augmented, sla, institution, opts);
  const role = complaint.filedAgainst?.role || "respondent";
  const type = law.respondentType(role);
  const list = law.PENALTIES[type];
  const deadline = new Date(complaint.deadline).toISOString().slice(0, 10);

  content.policyBasis = [
    `${law.HEC} §2.1, §2.3 — ${complaint.category.toLowerCase()} is prohibited conduct if it was unwelcome and affected the complainant's study or work or created a hostile environment.`,
    `${law.HEC} §3.1 — the policy covers this case: both parties belong to the university community (${complaint.department}).`,
    /hod|head|faculty|lecturer|professor/i.test(role) ? `${law.HEC} §2.6 — the respondent (${role}) holds authority over others, which makes harassment especially serious.` : null,
    `${law.HEC} §8.4; ${law.AJK} s.4(1) — charges to the respondent within 3 days; written defence within 7 days, otherwise ex parte.`,
    `${law.HEC} §8.7 — the committee decides on the totality of the circumstances, weighing credibility and context; unanimous or majority decision.`,
    `${law.HEC} §8.8; ${law.AJK} s.4(4) — written findings with reasons within 30 days (this case's deadline: ${deadline}); implementation within 7 days.`,
    type === "student" ? `${law.HEC} §10.1 — penalties for a student respondent.` : type === "employee" ? `${law.AJK} s.4(4); ${law.HEC} §10.2 — penalties for an employee respondent.` : `${law.HEC} §10.3 — penalties for a third party.`,
    `${law.HEC} §11.1; ${law.AJK} s.6 — either party may appeal within ${law.LEGAL_APPEAL_DAYS} days of the written decision.`,
    `${law.HEC} §13 — retaliation against the complainant or witnesses is a separate violation.`,
  ].filter(Boolean);

  const level = content.recommendedOutcome === "upheld" ? (content.severity === "High" ? "major" : "minor") : "none";
  content.penalty = {
    respondentType: type,
    level,
    measures: level === "major" ? [...list.major] : level === "minor" ? [...list.minor] : [],
    legalBasis: list.basis,
    reasoning:
      content.recommendedOutcome === "escalate"
        ? "The case goes to the Senior Review Panel, which decides any penalty."
        : level === "none"
        ? "No penalty: a violation is not established on the information available."
        : `The built-in rules can't weigh the evidence, so they list the ${level} penalties the rules allow for a ${type.replace("_", " ")}; the committee chooses the proportionate one.`,
  };

  const evidence = complaint.evidence || [];
  content.evidenceAssessment = [
    ...evidence.map((e, i) => ({ ref: `E${i + 1}`, item: e.label, whatItShows: e.fileId ? "Not examined — the built-in rules can't open files. The committee must review it." : "Described by the complainant; no file uploaded.", supports: "unclear", weight: "none" })),
    ...witness.map((w) => ({ ref: w.ref, item: `Witness statement (${w.relation})`, whatItShows: "Not analysed by the built-in rules — read it before voting.", supports: "unclear", weight: "none" })),
  ];
  content.evidenceReviewed = {
    mode: "labels",
    files: evidence.filter((e) => e.fileId).length,
    filesRead: 0,
    items: evidence.map((e, i) => ({ ref: `E${i + 1}`, label: e.label, kind: e.fileId ? String(e.mimeType || "file").split("/")[0] : "description", read: false, note: "The built-in rules can't examine evidence." })),
    witnessStatements: witness.length,
    complainantReplies: replies.reduce((n, r) => n + r.answers.length, 0),
  };
  content.cautions.unshift("No AI was available, so the evidence was not examined — every member must review the evidence and statements before agreeing.");
  content.cautions.push(`${law.HEC} §8.7: the absence of documents is not by itself decisive — weigh the credibility of both accounts at the hearing.`);

  const accepted = (opts.objections || []).filter((o) => o.accepted !== false);
  if (accepted.length) {
    content.objectionResponses = accepted.map((o) => ({
      member: o.name,
      point: o.reason,
      howAddressed: `Recorded in the decision; the built-in rules followed its direction (finding: ${OUTCOME_LABELS[content.recommendedOutcome]}).`,
    }));
  }
  return content;
}

/** Common finishing: panel and composition check, appeal-window caution. */
function finishDecision(content, sla, opts) {
  if (opts.panel?.length) {
    content.panel = opts.panel.map((m) => ({ name: m.name, designation: m.designation || "", department: m.department || "", committeeRole: m.committeeRole || "Member" }));
    content.compositionChecks = law.compositionChecks(opts.panel);
  }
  if (sla.appealDays < law.LEGAL_APPEAL_DAYS && !(content.cautions || []).some((c) => /appeal/i.test(c) && /30/.test(c))) {
    content.cautions = [
      ...(content.cautions || []),
      `The system's appeal window is set to ${sla.appealDays} days, but HEC Policy §11.1 and the AJK Act s.6 allow ${law.LEGAL_APPEAL_DAYS} days — tell the parties they have ${law.LEGAL_APPEAL_DAYS} days (admin: update Settings > SLA).`,
    ];
  }
  return content;
}

// ---------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------

const inflight = new Map(); // caseId -> Promise, so two requests never generate the same case twice at once

function solutionView(doc) {
  if (!doc) return null;
  const d = typeof doc.toObject === "function" ? doc.toObject() : doc;
  return {
    caseId: d.caseId,
    status: d.status,
    version: d.version,
    source: d.source,
    model: d.model || null,
    aiNote: d.aiNote || null,
    content: d.content || null,
    generatedAt: d.generatedAt || null,
    requestedByName: d.requestedByName || null,
    error: d.error || null,
    outcomeLabel: d.content?.recommendedOutcome ? OUTCOME_LABELS[d.content.recommendedOutcome] : null,
  };
}

async function loadComplaint(caseId) {
  const complaint = await Complaint.findOne({ caseId: String(caseId || "") }).lean();
  if (!complaint) throw AppError.notFound("Complaint not found.");
  return complaint;
}

/**
 * Generates (or revises) the solution for a case and stores it. Never throws
 * for AI problems — falls back to the policy rules — only for a missing case.
 * @param {string} caseId
 * @param {{id?,name,role}} actor
 * @param {{ previous?: object, objections?: Array<{name,reason}>, agreements?: Array<{name,reason}>, instructions?: string }} [opts]
 */
async function generate(caseId, actor, opts = {}) {
  if (inflight.has(caseId)) return inflight.get(caseId);
  const job = (async () => {
    const complaint = await loadComplaint(caseId);
    const { sla, institution } = await settingsService.getSettings();
    const previousDoc = await CaseSolution.findOne({ caseId });

    await CaseSolution.updateOne(
      { caseId },
      { $set: { complaint: complaint._id, status: "generating", requestedByName: actor?.name || "System", error: null } },
      { upsert: true }
    );

    const options = { previous: opts.previous || null, objections: opts.objections || [], agreements: opts.agreements || [], instructions: opts.instructions || "", panel: opts.panel || null };
    let content;
    let source = "policy-rules";
    let model = null;
    let aiNote = null;

    if (llm.isEnabled()) {
      try {
        ({ content, model } = await geminiDecision(complaint, sla, institution, options));
        source = "gemini";
      } catch (err) {
        logger.warn(`AI solution for ${caseId} fell back to policy rules: ${err.message}`);
        aiNote = `Gemini was unavailable (${String(err.message).slice(0, 160)}), so the built-in HEC policy rules were used.`;
      }
    } else {
      aiNote = "No Gemini API key is configured, so the built-in HEC policy rules were used.";
    }
    if (!content) content = await rulesDecision(complaint, sla, institution, options);
    finishDecision(content, sla, options);

    const version = (previousDoc?.version || 0) + 1;
    const saved = await CaseSolution.findOneAndUpdate(
      { caseId },
      {
        $set: {
          complaint: complaint._id,
          status: "ready",
          version,
          source,
          model,
          aiNote,
          content,
          generatedAt: new Date(),
          requestedByName: actor?.name || "System",
          error: null,
        },
      },
      { returnDocument: "after", upsert: true }
    );
    await audit.record(actor, opts.previous ? "case.ai_solution_revised" : "case.ai_solution_generated", "Complaint", caseId, { source, model, version });
    return saved;
  })()
    .catch(async (err) => {
      await CaseSolution.updateOne({ caseId }, { $set: { status: "failed", error: err.message } }).catch(() => {});
      throw err;
    })
    .finally(() => inflight.delete(caseId));
  inflight.set(caseId, job);
  return job;
}

/** Returns the case's ready solution, generating one first if needed. */
async function ensureReady(caseId, actor) {
  const existing = await CaseSolution.findOne({ caseId, status: "ready" });
  if (existing) return existing;
  return generate(caseId, actor);
}

/** Saves a proposal typed by a person (manual revision). */
async function saveEdited(caseId, actor, content) {
  const complaint = await loadComplaint(caseId);
  const previousDoc = await CaseSolution.findOne({ caseId });
  const clean = sanitizeContent(content, previousDoc?.content || {});
  const saved = await CaseSolution.findOneAndUpdate(
    { caseId },
    {
      $set: {
        complaint: complaint._id,
        status: "ready",
        version: (previousDoc?.version || 0) + 1,
        source: "edited",
        model: null,
        aiNote: `Edited by ${actor?.name || "a reviewer"}.`,
        content: clean,
        generatedAt: new Date(),
        requestedByName: actor?.name || "System",
        error: null,
      },
    },
    { returnDocument: "after", upsert: true }
  );
  await audit.record(actor, "case.ai_solution_edited", "Complaint", caseId, { version: saved.version });
  return saved;
}

async function getSolution(caseId) {
  return CaseSolution.findOne({ caseId: String(caseId || "") }).lean();
}

/** Fire-and-forget generation (e.g. right after a complaint is filed). */
function generateInBackground(caseId, actor) {
  setImmediate(() => {
    generate(caseId, actor).catch((err) => logger.warn(`Background AI solution for ${caseId} failed: ${err.message}`));
  });
}

module.exports = {
  OUTCOME_LABELS,
  generate,
  generateInBackground,
  ensureReady,
  saveEdited,
  getSolution,
  solutionView,
  sanitizeContent,
  _internal: { maskPersonalData, rulesSolution, caseFacts, userPrompt, systemPrompt, RESPONSE_SCHEMA, decisionTask, panelText, rulesDecision, sanitizeExtras },
};
