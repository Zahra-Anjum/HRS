/* eslint-disable no-console */
require("dotenv").config();
const mongoose = require("mongoose");
const env = require("../config/env");
const logger = require("../utils/logger");

const User = require("../models/User");
const Committee = require("../models/Committee");
const Complaint = require("../models/Complaint");
const Settings = require("../models/Settings");
const GuidelineSection = require("../models/GuidelineSection");
const FaqItem = require("../models/FaqItem");
const Counter = require("../models/Counter");
const CaseSolution = require("../models/CaseSolution");
const CommitteeReview = require("../models/CommitteeReview");
const SeniorReferral = require("../models/SeniorReferral");

const { ROLES, COMPLAINT_STATUS } = require("../config/constants");
const settingsService = require("../services/settings.service");

const FRESH = process.argv.includes("--fresh");
const DEFAULT_PASSWORD = process.env.SEED_PASSWORD || "Password123!"; // demo accounts only — change in any real deployment

async function upsertUser(u) {
  const passwordHash = await User.hashPassword(DEFAULT_PASSWORD);
  return User.findOneAndUpdate(
    { email: u.email },
    { ...u, passwordHash },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
  );
}

async function run() {
  await mongoose.connect(env.mongoUri);
  logger.info(`Seeding database: ${mongoose.connection.name}`);

  if (FRESH) {
    logger.warn("Dropping existing collections (--fresh)...");
    await Promise.all([
      User.deleteMany({}),
      Committee.deleteMany({}),
      Complaint.deleteMany({}),
      Settings.deleteMany({}),
      GuidelineSection.deleteMany({}),
      FaqItem.deleteMany({}),
      Counter.deleteMany({}),
      CaseSolution.deleteMany({}),
      CommitteeReview.deleteMany({}),
      SeniorReferral.deleteMany({}),
    ]);
  }

  // ---------------------------------------------------------------------
  // Settings (categories, departments, SLA, institution)
  // ---------------------------------------------------------------------
  await Settings.findOneAndUpdate(
    { singletonKey: "global" },
    {
      singletonKey: "global",
      categories: settingsService.DEFAULT_CATEGORIES,
      departments: settingsService.DEFAULT_DEPARTMENTS,
      sla: { investigationDays: env.hec.investigationDays, appealDays: env.hec.appealDays, reminderDays: env.hec.reminderDays },
      institution: {
        name: "University of Kotli, Azad Jammu & Kashmir",
        supportEmail: "hrs.support@uok.edu.pk",
        counsellingContact: "+92 5827 960 100",
        policyReference: "HEC Policy on Protection Against Harassment (Revised 2025)",
      },
    },
    { upsert: true }
  );

  // ---------------------------------------------------------------------
  // Users — one per role, matching the frontend's demo cast of characters.
  // ---------------------------------------------------------------------
  const users = await Promise.all(
    [
      { name: "Ali Hassan", role: ROLES.STUDENT, regNumber: "UOK-CS-22-014", department: "Computer Science", email: "ali.hassan@uok.edu.pk" },
      { name: "Zainab Qureshi", role: ROLES.STUDENT, regNumber: "UOK-ZOO-21-009", department: "Zoology", email: "zainab.qureshi@uok.edu.pk" },
      { name: "Hamza Khalid", role: ROLES.STUDENT, regNumber: "UOK-MATH-23-002", department: "Mathematics", email: "hamza.khalid@uok.edu.pk" },
      { name: "Dr. Ayesha Raza", role: ROLES.COMMITTEE_MEMBER, department: "Computer Science", email: "ayesha.raza@committee.uok.edu.pk", designation: "Associate Professor" },
      { name: "Dr. Farah Nasir", role: ROLES.COMMITTEE_MEMBER, department: "Zoology", email: "farah.nasir@committee.uok.edu.pk", designation: "Associate Professor" },
      { name: "Mr. Bilal Ahmed", role: ROLES.COMMITTEE_MEMBER, department: "Mathematics", email: "bilal.ahmed@committee.uok.edu.pk" },
      { name: "Prof. Dr. Nasreen Akhtar", role: ROLES.COMMITTEE_MEMBER, department: "Vice Chancellor's Office", email: "nasreen.akhtar@committee.uok.edu.pk" },
      // Third/fourth portal accounts so Inquiry Committees A and B each have 3
      // members who can log in — a case goes to 3 members for review.
      { name: "Ms. Sana Tariq", role: ROLES.COMMITTEE_MEMBER, department: "Registrar Office", email: "sana.tariq@committee.uok.edu.pk", designation: "Deputy Registrar (Student Affairs)" },
      { name: "Ms. Hina Malik", role: ROLES.COMMITTEE_MEMBER, department: "Registrar Office", email: "hina.malik@committee.uok.edu.pk", designation: "Assistant Registrar (Student Affairs)" },
      { name: "Dr. Adeel Abbasi", role: ROLES.COMMITTEE_MEMBER, department: "English", email: "adeel.abbasi@committee.uok.edu.pk", designation: "Assistant Professor" },
      { name: "Prof. Imran Sheikh", role: ROLES.FACULTY, department: "Chemistry", email: "imran.sheikh@uok.edu.pk" },
      { name: "Dr. Saima Yousaf", role: ROLES.HOD, department: "Education", email: "saima.yousaf@hod.uok.edu.pk" },
      { name: "Registrar Office", role: ROLES.ADMIN, department: "Administration", email: "admin@uok.edu.pk" },
      { name: "Bilal Sarwar", role: ROLES.STUDENT, regNumber: "UOK-EDU-20-031", department: "Education", email: "bilal.sarwar@uok.edu.pk", status: "Suspended" },
      // Senior offices — receive sensitive / high-priority cases automatically.
      { name: "Vice Chancellor", role: ROLES.VC, department: "Vice Chancellor's Office", email: "vc@uok.edu.pk", designation: "Vice Chancellor" },
      { name: "Registrar", role: ROLES.REGISTRAR, department: "Registrar Office", email: "registrar@uok.edu.pk", designation: "Registrar" },
    ].map(upsertUser)
  );
  const byEmail = Object.fromEntries(users.map((u) => [u.email, u]));
  logger.info(`Seeded ${users.length} users. Demo password for all: ${DEFAULT_PASSWORD}`);

  // ---------------------------------------------------------------------
  // Committees
  // ---------------------------------------------------------------------
  const committeesData = [
    {
      name: "Inquiry Committee A",
      scope: "Computer Science, Mathematics, Physics",
      chair: "Dr. Ayesha Raza",
      members: [
        { name: "Dr. Ayesha Raza", role: "Chairperson", department: "Computer Science", user: byEmail["ayesha.raza@committee.uok.edu.pk"]._id },
        { name: "Mr. Bilal Ahmed", role: "Member", department: "Mathematics", user: byEmail["bilal.ahmed@committee.uok.edu.pk"]._id },
        { name: "Ms. Sana Tariq", role: "Member (Student Affairs)", department: "Registrar Office", user: byEmail["sana.tariq@committee.uok.edu.pk"]._id },
      ],
    },
    {
      name: "Inquiry Committee B",
      scope: "Zoology, Chemistry, Education, English",
      chair: "Dr. Farah Nasir",
      members: [
        { name: "Dr. Farah Nasir", role: "Chairperson", department: "Zoology", user: byEmail["farah.nasir@committee.uok.edu.pk"]._id },
        { name: "Prof. Imran Sheikh", role: "Member", department: "Chemistry" },
        { name: "Ms. Hina Malik", role: "Member (Student Affairs)", department: "Registrar Office", user: byEmail["hina.malik@committee.uok.edu.pk"]._id },
        { name: "Dr. Adeel Abbasi", role: "Member", department: "English", user: byEmail["adeel.abbasi@committee.uok.edu.pk"]._id },
      ],
    },
    {
      name: "Senior Review Panel",
      scope: "University-wide — escalated and appeal cases only",
      chair: "Prof. Dr. Nasreen Akhtar (Vice Chancellor's nominee)",
      isSeniorReviewPanel: true,
      members: [
        { name: "Prof. Dr. Nasreen Akhtar", role: "Chairperson", department: "Vice Chancellor's Office", user: byEmail["nasreen.akhtar@committee.uok.edu.pk"]._id },
        { name: "Barrister Waqas Chaudhry", role: "Legal advisor", department: "External" },
        { name: "Dr. Ayesha Raza", role: "Rotating member", department: "Computer Science", user: byEmail["ayesha.raza@committee.uok.edu.pk"]._id },
      ],
    },
  ];
  for (const c of committeesData) {
    await Committee.findOneAndUpdate({ name: c.name }, c, { upsert: true, setDefaultsOnInsert: true });
  }
  logger.info(`Seeded ${committeesData.length} committees.`);

  // ---------------------------------------------------------------------
  // Complaints — representative cases across every status.
  // ---------------------------------------------------------------------
  const day = 24 * 60 * 60 * 1000;
  const now = Date.now();
  const complaintsData = [
    {
      caseId: "HRS-2026-0128", category: "Verbal harassment", department: "Computer Science",
      filedBy: { anonymous: true }, filedAgainst: { role: "Faculty member" },
      dateFiled: new Date(now - 2 * day), status: COMPLAINT_STATUS.PENDING_REVIEW, priority: "High",
      description: "Complainant reports a faculty member making repeated demeaning comments about their appearance during lab sessions.",
      evidence: [{ label: "Written statement (2 pages)" }, { label: "Class attendance record" }],
      timeline: [{ date: new Date(now - 2 * day), actor: "System", note: "Complaint submitted and logged." }],
    },
    {
      caseId: "HRS-2026-0127", category: "Online / messaging", department: "Computer Science",
      filedBy: { anonymous: false, user: byEmail["ali.hassan@uok.edu.pk"]._id, regNumber: "UOK-CS-22-014", name: "Ali Hassan" },
      filedAgainst: { role: "Fellow student" }, committee: "Inquiry Committee B",
      dateFiled: new Date(now - 3 * day), status: COMPLAINT_STATUS.UNDER_INVESTIGATION, priority: "Medium",
      description: "Complainant reports repeated unwelcome messages on a class group chat after asking the sender to stop.",
      evidence: [{ label: "Screenshot bundle (4 files)" }, { label: "Chat export (.pdf)" }],
      timeline: [
        { date: new Date(now - 3 * day), actor: "System", note: "Complaint submitted and logged." },
        { date: new Date(now - 2 * day), actor: "Dr. Farah Nasir", note: "Reviewed initial evidence, scheduling a hearing." },
      ],
    },
    {
      caseId: "HRS-2026-0091", category: "Verbal harassment", department: "Computer Science",
      filedBy: { anonymous: false, user: byEmail["ali.hassan@uok.edu.pk"]._id, regNumber: "UOK-CS-22-014", name: "Ali Hassan" },
      filedAgainst: { role: "Fellow student" }, committee: "Inquiry Committee A",
      dateFiled: new Date(now - 60 * day), status: COMPLAINT_STATUS.RESOLVED, priority: "Medium",
      decisionDate: new Date(now - 30 * day), outcome: "Upheld — recommendation for sanction sent to the Registrar.", caseOutcomeCode: "upheld",
      description: "Complainant reported repeated insults during group project work. Committee found the complaint substantiated.",
      evidence: [{ label: "Chat logs" }, { label: "3 witness statements" }],
      timeline: [
        { date: new Date(now - 60 * day), actor: "System", note: "Complaint submitted and logged." },
        { date: new Date(now - 30 * day), actor: "Dr. Ayesha Raza", note: "Complaint upheld; recommendation sent to the Registrar for sanction." },
      ],
    },
    {
      caseId: "HRS-2026-0126", category: "Academic coercion", department: "Zoology",
      filedBy: { anonymous: false, user: byEmail["zainab.qureshi@uok.edu.pk"]._id, regNumber: "UOK-ZOO-21-009", name: "Zainab Qureshi" },
      filedAgainst: { role: "Faculty member" }, committee: "Inquiry Committee A",
      dateFiled: new Date(now - 40 * day), status: COMPLAINT_STATUS.OVERDUE, priority: "High",
      description: "Complainant alleges a thesis supervisor conditioned approval of a field research proposal on attending personal outings outside university hours.",
      evidence: [{ label: "Email correspondence (6 messages)" }, { label: "Supervision log" }],
      timeline: [{ date: new Date(now - 40 * day), actor: "System", note: "Complaint submitted and logged." }],
    },
    {
      caseId: "HRS-2026-0125", category: "Retaliation", department: "Chemistry",
      filedBy: { anonymous: true }, filedAgainst: { role: "HOD" }, committee: "Senior Review Panel",
      dateFiled: new Date(now - 8 * day), status: COMPLAINT_STATUS.UNDER_INVESTIGATION, priority: "High",
      description: "Complainant alleges reduced teaching-assistant hours were assigned shortly after raising a separate harassment concern verbally with the department.",
      evidence: [{ label: "TA schedule (before/after)" }, { label: "Written statement" }],
      timeline: [{ date: new Date(now - 8 * day), actor: "System", note: "Escalated directly to Senior Review Panel given retaliation concern." }],
    },
  ];

  for (const c of complaintsData) {
    const sla = { investigationDays: env.hec.investigationDays };
    const deadline = new Date(new Date(c.dateFiled).getTime() + sla.investigationDays * day);
    await Complaint.findOneAndUpdate({ caseId: c.caseId }, { ...c, deadline }, { upsert: true, setDefaultsOnInsert: true });
  }
  // Keep the case-id counter ahead of the highest seeded number so new
  // complaints created after seeding don't collide (HRS-2026-0128 -> next 0129).
  await Counter.findOneAndUpdate({ key: `complaint:2026` }, { $max: { seq: 128 } }, { upsert: true });
  logger.info(`Seeded ${complaintsData.length} complaints.`);

  // Forward the seeded open cases to the Vice Chancellor / Registrar by
  // sensitivity and priority (quiet — no emails).
  await require("../services/seniorRouting.service").backfillOpenCases();

  // ---------------------------------------------------------------------
  // Guidelines & FAQ (committee handbook content)
  // ---------------------------------------------------------------------
  const guidelineSections = [
    {
      order: 1, title: "Before the hearing",
      points: [
        "Confirm you have no conflict of interest with either party; recuse yourself and notify the Registrar if you do.",
        "Review all submitted evidence and the complainant's statement in full before scheduling.",
        "Notify the respondent in writing, giving at least 3 working days to prepare a response.",
        "Offer the complainant the option to attend remotely or with a support person present.",
      ],
    },
    {
      order: 2, title: "Conducting the hearing",
      points: [
        "Hear both parties separately unless both explicitly consent to a joint session.",
        "Keep a written or recorded record of proceedings, stored only in the case file.",
        "Stick to the scope of the complaint as filed — new allegations require a new or amended complaint.",
        "Maintain a neutral, non-adversarial tone; this is an inquiry, not a trial.",
      ],
    },
    {
      order: 3, title: "Reaching a decision",
      points: [
        "Decide on the balance of probabilities: is it more likely than not that the conduct occurred?",
        "Document the reasoning behind the decision, not just the outcome.",
        "Recommend proportionate action — from mediation and counselling to formal sanction or escalation.",
        "Cases involving senior faculty, HODs, or repeated respondents should be referred to the Senior Review Panel.",
      ],
    },
    {
      order: 4, title: "Timelines & escalation",
      points: [
        "Investigations must conclude within 30 days of assignment; request an extension from the Registrar in writing if at risk of missing this.",
        "Either party may appeal a decision within 14 days of the written outcome being issued.",
        "Retaliation of any kind against a complainant or witness is a separate, serious violation and should be reported immediately.",
      ],
    },
  ];
  for (const s of guidelineSections) {
    await GuidelineSection.findOneAndUpdate({ order: s.order }, s, { upsert: true });
  }

  const faqItems = [
    { order: 1, question: "What if the complainant wants to remain anonymous throughout?", answer: "Their identity is withheld from the respondent by default. You may still need identifying details to assess credibility — request these from the Registrar rather than the complainant directly." },
    { order: 2, question: "Can I dismiss a complaint without a full hearing?", answer: "Only if it clearly falls outside the policy's scope (for example, a matter unrelated to harassment). Document the reason and route it back to the Registrar for review before closing." },
    { order: 3, question: "What happens if the respondent doesn't respond?", answer: "Proceed with the information available after a reasonable notice period (typically 5 working days), and note the non-response in your decision." },
    { order: 4, question: "How much detail should go in the note sent to the Registrar?", answer: "Enough for the Registrar to understand where the case stands and any blockers — you don't need to restate the full case file each time." },
  ];
  for (const f of faqItems) {
    await FaqItem.findOneAndUpdate({ order: f.order }, f, { upsert: true });
  }
  logger.info(`Seeded ${guidelineSections.length} guideline sections and ${faqItems.length} FAQ items.`);

  logger.info("Seeding complete.");
  logger.info(`Demo login — any account above with password: ${DEFAULT_PASSWORD}`);
  await mongoose.disconnect();
  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
