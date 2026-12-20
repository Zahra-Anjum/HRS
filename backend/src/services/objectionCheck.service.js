// -----------------------------------------------------------------------
// The AI agent checks a review member's reason for disagreeing.
//
// A reason is VALID when it shows the proposed decision got something
// wrong: evidence missed, misread or wrongly weighed; a rule misapplied
// (wrong section, penalty not allowed or out of proportion, wrong
// timeline, unfair procedure); a relevant fact on record overlooked; or a
// needed protection or referral left out. It is NOT VALID when it gives no
// real reason, contradicts the evidence without explaining why, rests on
// prejudice or irrelevant factors (character, dress, the respondent's
// standing, a delay in complaining, the university's image), or asks for
// something the rules don't allow. PARTLY VALID when only some points hold.
//
// Valid points are added to the decision automatically (committeeReview
// service). The Registrar or the panel's Chairperson can still accept a reason
// the AI rejected — people keep the final say.
// -----------------------------------------------------------------------

const env = require("../config/env");
const logger = require("../utils/logger");
const llm = require("./llm.service");
const law = require("../utils/harassmentLaw");
const aiEvidence = require("./aiEvidence.service");
const settingsService = require("./settings.service");

const VERDICTS = ["valid", "partly_valid", "not_valid"];

const SCHEMA = {
  type: "OBJECT",
  properties: {
    verdict: { type: "STRING", enum: VERDICTS },
    explanation: { type: "STRING" },
    acceptedPoints: { type: "ARRAY", items: { type: "STRING" } },
    rejectedPoints: { type: "ARRAY", items: { type: "STRING" } },
    legalReference: { type: "STRING" },
  },
  required: ["verdict", "explanation", "acceptedPoints", "rejectedPoints"],
};

const clip = (s, n) => String(s ?? "").trim().slice(0, n);
const clipList = (a, items = 8, len = 500) => (Array.isArray(a) ? a : []).map((x) => clip(x, len)).filter(Boolean).slice(0, items);

/** Does the reason point at evidence (so the checker should see the files again)? */
const mentionsEvidence = (text) => /\b([EWM]\d{1,2}|evidence|screenshot|photo|picture|image|video|audio|recording|voice|witness|statement|message|chat|whatsapp|document|pdf|file)\b/i.test(text);

// ---------------------------------------------------------------------
// Built-in check (no API key / AI unavailable)
// ---------------------------------------------------------------------

const GENERIC = /^(i\s+)?(do\s+not|don'?t|dis)?\s*agree\b|^(not|no)\s+(good|right|fair|correct|ok|okay)\b|^(wrong|incorrect|bad|unfair)\b|^no reason|^as discussed|^see above/i;
const PREJUDICE =
  /\b(her|his|their)\s+(dress|clothes|clothing|character|past|reputation|behaviou?r outside)\b|\b(respected|senior|reputed|famous|well[- ]known)\s+(professor|teacher|faculty|person|man|woman)\b|\b(complained|reported)\s+(so\s+)?late\b|\b(waited|took)\s+(too|so|very)\s+long\b|\btoo\s+late\s+to\s+(report|complain)\b|\bdelay(ed)?\s+in\s+(reporting|complaining)\b|why\s+(didn'?t|did not)\s+(she|he|they)\s+(complain|report)|\b(university'?s|department'?s|institution'?s)\s+(image|name|reputation)\b|\bbad name\b|\bfamily (matter|honou?r)\b/i;
const IDENTITY = /\b(reveal|disclose|find out|tell (us|the respondent))\b.{0,40}\b(identity|name|who)\b/i;

function builtInCheck(reason) {
  const text = String(reason || "").trim();
  // What's left after "I disagree because …" must actually say something.
  const core = text.replace(/^(i\s+)?(strongly\s+)?(do\s+not\s+|don'?t\s+|dis)?agree(\s+with\s+(this|the proposal|it|the decision))?[\s,.:;-]*(because|as|since)?\s*/i, "");
  const words = core.split(/\s+/).filter(Boolean).length;
  if (words < 5 || (words < 8 && GENERIC.test(core))) {
    return {
      verdict: "not_valid",
      explanation:
        "Your reason doesn't yet say what is wrong with the proposal or what should change. Please point to the evidence (E1, W1 …), the rule, or the part of the decision you would change, and how.",
      acceptedPoints: [],
      rejectedPoints: [text],
      legalReference: `${law.HEC} §8.8 (findings must be reasoned)`,
    };
  }
  if (PREJUDICE.test(text)) {
    return {
      verdict: "not_valid",
      explanation:
        "This reason relies on factors the rules say are irrelevant to whether harassment happened — such as a person's character, dress or standing, the institution's image, or a delay in reporting. The decision has to rest on the evidence and the totality of the circumstances.",
      acceptedPoints: [],
      rejectedPoints: [text],
      legalReference: `${law.HEC} §8.7; ${law.AJK}, Code of Conduct (delay in reporting does not affect the merits)`,
    };
  }
  if (IDENTITY.test(text)) {
    return {
      verdict: "not_valid",
      explanation: "The rules require strict confidentiality, and an anonymous complainant's identity can't be disclosed. Please give a reason about the evidence or the rules instead.",
      acceptedPoints: [],
      rejectedPoints: [text],
      legalReference: `${law.HEC} §9`,
    };
  }
  return {
    verdict: "valid",
    explanation: "Accepted: your reason gives specific grounds. (No AI was available to check it in depth, so it has been passed on to the revision as given.)",
    acceptedPoints: [text],
    rejectedPoints: [],
    legalReference: "",
  };
}

// ---------------------------------------------------------------------
// AI check
// ---------------------------------------------------------------------

function systemPrompt(institution, sla) {
  return `You are the case-analysis agent of the Harassment Reporting System of ${institution.name}. A member of the three-member inquiry panel has DISAGREED with the proposed decision and given a reason. Your job is to check, fairly and strictly, whether the reason is valid — so that valid points can be added to the decision, and the member is told clearly why any point is not accepted.

A point is VALID when it shows the proposal is wrong or incomplete, for example:
- evidence on file (E1…, W1…, M1…) was missed, misread or given the wrong weight — and the evidence actually supports the member;
- a rule was misapplied: wrong section, a finding the evidence doesn't support, a penalty not on the allowed list or out of proportion (too harsh OR too lenient), the wrong respondent category, a missing interim protection, wrong timelines, or unfair procedure (e.g. the respondent not given the chance to answer);
- a relevant fact on the record was overlooked; or a needed caution was left out (conflict of interest, criminal referral, protection from retaliation).
A point is NOT VALID when it:
- gives no real reason, or only restates disagreement;
- contradicts the evidence without explaining why;
- rests on prejudice or irrelevant factors: the complainant's or respondent's character, dress, relationships or reputation, the respondent's seniority, a delay in reporting (it does not affect the merits), or the institution's image;
- asks for something the rules don't allow: a penalty not on the list, mediation for serious or physical conduct without the complainant's consent, revealing an anonymous complainant, or treating an unproven complaint as mala fide.
Use "partly_valid" when some points hold and others don't; list each in acceptedPoints / rejectedPoints (one short sentence each, in your own words).

"explanation" is addressed to the member: 2-4 respectful sentences saying what is accepted and why anything is not, citing evidence references and the rule sections. Be neutral; never assume the member's motives. "legalReference" lists the main sections relied on. Reply with JSON only.

${law.rulesText({ institutionName: institution.name, configuredAppealDays: sla.appealDays, configuredInvestigationDays: sla.investigationDays })}`;
}

function proposalForPrompt(content) {
  const { evidenceReviewed, panel, compositionChecks, ...rest } = content || {};
  return JSON.stringify(rest, null, 2);
}

/**
 * @param {object} complaint - lean Complaint
 * @param {object} proposal - the round's proposal content
 * @param {{ name, designation?, committeeRole?, reason }} objection
 * @param {{ others?: Array<{name, decision, reason}> }} [ctx]
 * @returns {Promise<{ status, explanation, acceptedPoints, rejectedPoints, legalReference, source, model }>}
 */
async function checkObjection(complaint, proposal, objection, ctx = {}) {
  const { sla, institution } = await settingsService.getSettings();
  if (!llm.isEnabled()) return finish(builtInCheck(objection.reason), "rules", null, "No Gemini API key is configured.");

  let pkg = null;
  try {
    const withFiles = env.ai.readEvidence && mentionsEvidence(objection.reason);
    pkg = withFiles ? await aiEvidence.buildEvidencePackage(complaint) : null;
    const { caseFacts } = require("./caseSolution.service")._internal;
    const head = [
      `CASE FILE\n${caseFacts(complaint, sla)}`,
      pkg ? pkg.intro : "The evidence itself is not attached; rely on the proposal's evidenceAssessment and the case file.",
      `PROPOSED DECISION THE MEMBER DISAGREES WITH\n${proposalForPrompt(proposal)}`,
    ].join("\n\n");
    const others = (ctx.others || []).filter((o) => o.decision).map((o) => `- ${o.name}: ${o.decision}${o.reason ? ` — ${o.reason}` : ""}`);
    const tail = [
      `THE MEMBER'S OBJECTION\nMember: ${objection.name}${objection.designation ? ` (${objection.designation})` : ""}${objection.committeeRole ? `, committee role: ${objection.committeeRole}` : ""}\nReason: ${objection.reason}`,
      others.length ? `OTHER PANEL RESPONSES THIS ROUND (context only)\n${others.join("\n")}` : "",
      "TASK\nCheck the reason against the evidence and the rules. Judge the reason on its merits, not the member's seniority. Return the verdict JSON.",
    ]
      .filter(Boolean)
      .join("\n\n");

    for (const attempt of pkg ? [{}, { dropRisky: true }, { textOnly: true }] : [{ textOnly: true }]) {
      const parts = [{ text: head }, ...(pkg ? aiEvidence.finalizeParts(pkg.parts, attempt) : []), { text: tail }];
      try {
        const { data, model } = await llm.completeJsonParts({
          system: systemPrompt(institution, sla),
          parts,
          schema: SCHEMA,
          maxTokens: 4096,
          timeoutMs: pkg && aiEvidence.hasMedia(pkg.parts) ? 180000 : 60000,
        });
        const verdict = VERDICTS.includes(String(data?.verdict || "").toLowerCase()) ? String(data.verdict).toLowerCase() : null;
        if (!verdict || !clip(data?.explanation, 10)) throw new Error("The AI reply had no verdict.");
        return finish({ ...data, verdict }, "gemini", model);
      } catch (err) {
        if (err.status !== 400 || !pkg) throw err;
      }
    }
    throw new Error("Gemini could not check the reason.");
  } catch (err) {
    logger.warn(`Objection check for ${complaint.caseId} fell back to the built-in check: ${err.message}`);
    return finish(builtInCheck(objection.reason), "rules", null, `The AI was unavailable (${String(err.message).slice(0, 120)}).`);
  } finally {
    if (pkg) await pkg.cleanup();
  }
}

function finish(r, source, model, note) {
  return {
    status: r.verdict,
    explanation: clip(r.explanation, 1500),
    acceptedPoints: clipList(r.acceptedPoints),
    rejectedPoints: clipList(r.rejectedPoints),
    legalReference: clip(r.legalReference, 400),
    source,
    model: model || undefined,
    note: note || undefined,
    checkedAt: new Date(),
  };
}

module.exports = { checkObjection, builtInCheck, _internal: { mentionsEvidence, systemPrompt } };
