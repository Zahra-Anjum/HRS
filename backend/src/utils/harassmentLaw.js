// -----------------------------------------------------------------------
// The harassment rules the AI agent decides by.
//
// University of Kotli is an HEC-recognised university in Azad Jammu &
// Kashmir, so three instruments apply, plus the criminal law:
//
//  1. HEC Policy on Protection Against Harassment in Higher Education
//     Institutions (Revised 2025) — notified by HEC on 15 October 2025,
//     binding on all HEIs, superseding the 2020/2024 versions.
//  2. Azad Jammu and Kashmir Protection against Harassment of Women at the
//     Workplace Act, 2014 (Act XX of 2014) — for complaints against
//     employees (faculty, HODs, staff).
//  3. Protection against Harassment of Women at the Workplace Act, 2010,
//     as amended in 2022 — the federal law the HEC policy is built on.
//  4. Criminal law: Pakistan Penal Code s.509; Prevention of Electronic
//     Crimes Act 2016 ss.21 and 24.
//
// This is a summary for the AI and the built-in rules, not legal advice.
// Section numbers are cited so the committee can check the source text.
// If HEC or the AJK Government amend these instruments, update this file.
// -----------------------------------------------------------------------

const HEC = "HEC Policy on Protection Against Harassment in HEIs (Revised 2025)";
const AJK = "AJK Protection against Harassment of Women at the Workplace Act, 2014";
const FED = "Protection against Harassment of Women at the Workplace Act, 2010 (amended 2022)";

const LEGAL_APPEAL_DAYS = 30;

/** Allowed penalties, by who the respondent is. */
const PENALTIES = {
  student: {
    minor: ["Warning", "Reprimand (may be considered in any future case)"],
    major: ["Disciplinary probation", "Withholding of the degree for a specified period", "Suspension", "Expulsion"],
    additional: [
      "Campus service",
      "Relocation from campus housing",
      "Exclusion from parts of campus or from activities",
      "Gender-sensitivity education programme",
      "Entry on the student's record for up to seven years (not for a first minor violation)",
    ],
    basis: `${HEC} §10.1`,
  },
  employee: {
    minor: [
      "Censure",
      "Withholding of promotion or increment for a specified period",
      "Stoppage at an efficiency bar for a specified period",
      "Recovery of compensation payable to the complainant from the respondent's pay or other sources",
    ],
    major: [
      "Reduction to a lower post or time scale, or to a lower stage in a time scale",
      "Compulsory retirement",
      "Removal from service",
      "Dismissal from service",
      "Fine (part of which may be paid to the complainant as compensation)",
    ],
    additional: [
      "Oral or written reprimand",
      "Counselling or training",
      "Entry on the personnel file",
      "Exclusion from parts of the premises or from activities",
    ],
    basis: `${AJK} s.4(4); ${HEC} §10.2`,
  },
  third_party: {
    minor: ["Written warning", "Exclusion from campus areas or activities"],
    major: ["Ban from campus", "Termination of the contract or service arrangement", "Referral to the police"],
    additional: ["Report to the person's own employer or institution"],
    basis: `${HEC} §10.3 (penalty proportionate to the offence and the person's link with the university)`,
  },
};

/** Which penalty list applies to the respondent's role. */
function respondentType(role) {
  const r = String(role || "").toLowerCase();
  if (/student/.test(r)) return "student";
  if (/visitor|vendor|contractor|guest|third|outsider|service provider/.test(r)) return "third_party";
  return "employee"; // faculty member, HOD, staff member, visiting lecturer
}

/** The rules, as given to the AI agent. Kept compact: every line is something the decision can turn on. */
function rulesText({ institutionName, configuredAppealDays, configuredInvestigationDays } = {}) {
  return `APPLICABLE RULES (${institutionName || "the university"} is an HEC-recognised university in Azad Jammu & Kashmir)

A. ${HEC} — binding on every HEI (notified 15 Oct 2025)
- §2.1 Harassment: unwelcome advances, requests for favours, verbal, written or physical conduct, or demeaning attitudes, where (a) submission is made a condition of study/work, (b) submission or rejection is used for an academic or employment decision, or (c) it unreasonably interferes with performance or creates an intimidating, hostile or offensive environment.
- §2.3 Specifically prohibited (non-exhaustive): (a) rape-type acts; (b) non-consensual sexual contact; (c) sexual exploitation and violations of sexual privacy (e.g. taking or sharing intimate images without consent); (d) persistent or serious sex- or gender-based conduct creating a hostile atmosphere, including stalking; (e) gender discrimination (adverse treatment based on gender, not merit).
- §2.4 Conduct by e-mail, social media, text, phone or voicemail is covered. §2.5 Any gender can be complainant or respondent.
- §2.6 Harassment by a person in authority (teacher, supervisor, HOD) is especially serious. §2.7 Conduct towards an impaired person is especially egregious.
- §3.1 Covers students, faculty, staff, interns and third parties; on campus, nearby, off campus if linked to a university activity, and use of university networks.
- §6.1 Interim measures: change of class/exam schedule or section, counselling/medical help, change of work assignment, neutral assessment arrangements, no-contact order, change of housing, informing security/police.
- §7.2 Inquiry Committee: three members, at least one woman, one from senior management, appointed by the Vice Chancellor, who also appoints the Chair; no conflict of interest; a member complained against is replaced.
- §8.2 The committee first decides (by majority) whether the conduct falls under §§2–3. §8.4 Charges to the respondent within 3 days of the written complaint; written defence within 7 days, otherwise the inquiry may proceed ex parte. §8.5 Closed hearings; parties may be accompanied/represented; cross-examination allowed; witnesses can be called.
- §8.7 Validity is judged on the TOTALITY OF THE CIRCUMSTANCES; the presence or absence of evidence cannot always be the sole criterion — credibility and context must be weighed. Decisions are unanimous or by majority.
- §8.8 Written findings with reasons (and any dissent) go to the Vice Chancellor within 30 days; the decision is implemented within 7 days.
- §9 Strict confidentiality. §10 Penalties (lists below). §11 Either party may appeal within 30 days of notification (grounds: whether the conduct falls under the policy; material information not considered; unfair or disproportionate penalty; procedural unfairness); decided within 30 days.
- §12 Knowingly false allegations made with malice are a serious offence — but a complaint that is merely unproven is NOT mala fide.
- §13 Reprisal against anyone who complains or takes part is prohibited and separately punishable. §14.2 Intimate or romantic relationships between faculty and students are prohibited.

B. ${AJK} (Act XX of 2014) — complaints against employees
- s.3 Inquiry Committee of three: at least one woman, one from senior management, one senior employee representative; outsiders may be co-opted; a member complained against is replaced.
- s.4(1) Charges within 3 days; written defence within 7 days, otherwise ex parte. s.4(4) Findings and recommendations to the Competent Authority within 30 days of starting the inquiry. s.4(5) The Competent Authority imposes the penalty within one week.
- s.4(4) Minor penalties: censure; withholding promotion/increment for a period; stoppage at an efficiency bar; recovery of compensation for the complainant. Major penalties: reduction to a lower post/scale/stage; compulsory retirement; removal from service; dismissal from service; fine (part payable to the complainant).
- s.5(3) If allegations are found false AND made with mala fide intent, the committee may recommend action against the complainant.
- s.6 Appeal to the Appellate Authority (District & Sessions Judge) within 30 days of the written decision, decided within 30 days; s.9 further appeal to the High Court within 60 days.
- Code of Conduct: harassment includes abuse of authority, creating a hostile environment, and retaliation; a delay in reporting does not affect the merits; the employer should keep the parties apart during the inquiry.

C. ${FED}
- The 2022 amendment widened harassment beyond sexual conduct to include gender-based discrimination, made "any person" a complainant, and extended protection to students. The HEC policy is made in light of this Act. For conduct under the Act, an appeal may also go to the Ombudsperson within 30 days (HEC §11.2).

D. Criminal law — the inquiry is in addition to, not instead of, criminal proceedings
- Pakistan Penal Code s.509: insulting modesty or causing sexual harassment — imprisonment up to 3 years, or fine up to Rs 500,000, or both.
- Prevention of Electronic Crimes Act 2016: s.21 offences against the modesty of a person or minor online (e.g. sharing or threatening to share intimate images); s.24 cyber-stalking.
- For physical sexual assault, threats of violence, blackmail with images, or anything involving a minor, the committee should tell the complainant of the right to report to the police or the federal cyber-crime authority, and must not delay protective measures.

PENALTY LISTS (recommend ONLY from the list for the respondent's type)
- Student respondent (${PENALTIES.student.basis}) — minor: ${PENALTIES.student.minor.join("; ")}. Major/serious: ${PENALTIES.student.major.join("; ")}. May be added: ${PENALTIES.student.additional.join("; ")}.
- Employee respondent (${PENALTIES.employee.basis}) — minor: ${PENALTIES.employee.minor.join("; ")}. Major: ${PENALTIES.employee.major.join("; ")}. Also available: ${PENALTIES.employee.additional.join("; ")}.
- Third party (${PENALTIES.third_party.basis}).

THIS UNIVERSITY'S SYSTEM SETTINGS
- Investigation window: ${configuredInvestigationDays ?? 30} days from filing. Appeal window configured: ${configuredAppealDays ?? 14} days.${
    configuredAppealDays && configuredAppealDays < LEGAL_APPEAL_DAYS
      ? ` NOTE: HEC §11.1 and AJK Act s.6 both allow ${LEGAL_APPEAL_DAYS} days — tell the parties they have ${LEGAL_APPEAL_DAYS} days and flag the shorter setting in "cautions".`
      : ""
  }`;
}

/**
 * Inquiry committee composition check (HEC §7.2; AJK Act s.3).
 * Gender isn't recorded in the system, so "at least one woman" can only be
 * flagged for the Registrar to confirm.
 * @param {Array<{name, designation, committeeRole, department}>} panel
 */
function compositionChecks(panel) {
  const members = Array.isArray(panel) ? panel : [];
  // Senior-management posts (administrative seniority, not academic rank).
  const seniorRx = /\b(vice[- ]chancellor|pro[- ]vice|registrar|dean|director|treasurer|controller|provost|principal|head of (the )?department|hod|chair(man|person)? of (the )?department)\b/i;
  const hasChair = members.some((m) => /chair/i.test(m.committeeRole || ""));
  const senior = members.filter((m) => seniorRx.test(m.designation || ""));
  return [
    {
      rule: "Three members (HEC §7.2(a); AJK Act s.3)",
      status: members.length >= 3 ? "met" : "not met",
      detail: `${members.length} member${members.length === 1 ? "" : "s"} on the panel.`,
    },
    {
      rule: "A Chairperson is designated (HEC §7.2(e))",
      status: hasChair ? "met" : "not met",
      detail: hasChair ? `Chair: ${members.find((m) => /chair/i.test(m.committeeRole || "")).name}.` : "No member is recorded as Chairperson.",
    },
    {
      rule: "At least one member from senior management (HEC §7.2(a); AJK Act s.3)",
      status: senior.length ? "met" : "confirm",
      detail: senior.length
        ? `Senior: ${senior.map((m) => `${m.name}${m.designation ? ` (${m.designation})` : ""}`).join(", ")}.`
        : "No member's recorded designation shows a senior-management post — confirm, or record designations in the members' profiles.",
    },
    (() => {
      const women = members.filter((m) => m.gender === "Female");
      const unknown = members.filter((m) => !m.gender || m.gender === "Prefer not to say");
      return {
        rule: "At least one woman (HEC §7.2(a); AJK Act s.3)",
        status: women.length ? "met" : unknown.length ? "confirm" : "not met",
        detail: women.length
          ? `Woman member: ${women.map((m) => m.name).join(", ")}.`
          : unknown.length
            ? `Gender isn't recorded for ${unknown.map((m) => m.name).join(", ")} — they can add it under Profile, or the Registrar should confirm.`
            : "No member is a woman — the committee must include at least one.",
      };
    })(),
  ];
}

module.exports = { HEC, AJK, FED, LEGAL_APPEAL_DAYS, PENALTIES, respondentType, rulesText, compositionChecks };
