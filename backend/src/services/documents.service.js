// -----------------------------------------------------------------------
// Case documents — generated as PDFs on demand (nothing is stored):
//   * Case summary   — full case file: details, description, every piece of
//                      evidence, timeline, and the evidence PHOTOS embedded
//                      in an appendix.
//   * Decision letter — formal outcome letter with appeal rights, available
//                      once the committee has recorded a decision.
// Access: the Registrar and Committee members (checked in the route).
// -----------------------------------------------------------------------

const path = require("path");
const fs = require("fs");
const PDFDocument = require("pdfkit");

const Complaint = require("../models/Complaint");
const Committee = require("../models/Committee");
const AppError = require("../utils/AppError");
const audit = require("./audit.service");
const settingsService = require("./settings.service");
const evidenceService = require("./evidence.service");
const hecPolicy = require("../utils/hecPolicy");
const { COMPLAINT_STATUS } = require("../config/constants");

const LOGO_PATH = path.join(__dirname, "..", "assets", "university-logo.png");
const COLORS = { ink: "#0d2438", teal: "#0f8f86", soft: "#55707d", line: "#d7e2e8", alt: "#eaf1f4", red: "#b42318" };
const EMBEDDABLE_IMAGES = ["image/jpeg", "image/png"]; // what PDF can embed directly

// Standard PDF fonts only cover Latin text. Replace other scripts (e.g. Urdu)
// with a marker instead of printing garbled characters.
const WINANSI_EXTRA = "–—‘’‚“”„•…€™†‡‰‹›ŒœŠšŸŽž";
function pdfSafe(value) {
  const str = value === undefined || value === null || value === "" ? "—" : String(value);
  let out = "";
  let inUnsupported = false;
  for (const ch of str) {
    const ok = ch.codePointAt(0) <= 0xff || WINANSI_EXTRA.includes(ch);
    if (ok) {
      out += ch;
      inUnsupported = false;
    } else if (!inUnsupported) {
      out += "[non-Latin text — view in portal]";
      inUnsupported = true;
    }
  }
  return out.replace(/\[non-Latin text — view in portal\](\s*\[non-Latin text — view in portal\])+/g, "[non-Latin text — view in portal]");
}

const fmtDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "—");
const fmtDateTime = (d) => new Date(d).toISOString().replace("T", " ").slice(0, 16) + " UTC";
function fmtSize(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
function kindLabel(mime = "") {
  if (mime.startsWith("image/")) return "Photo";
  if (mime === "application/pdf") return "PDF";
  if (mime.startsWith("video/")) return "Video";
  if (mime.startsWith("audio/")) return "Audio";
  if (mime === "text/plain") return "Text file";
  return "Document";
}

/** Renders a pdfkit document into a Buffer. */
function render(build) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margins: { top: 56, bottom: 64, left: 56, right: 56 }, bufferPages: true });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    Promise.resolve(build(doc))
      .then(() => doc.end())
      .catch(reject);
  });
}

function contentWidth(doc) {
  return doc.page.width - doc.page.margins.left - doc.page.margins.right;
}

function ensureSpace(doc, needed) {
  if (doc.y + needed > doc.page.height - doc.page.margins.bottom) doc.addPage();
}

function letterhead(doc, institution, subtitle) {
  const left = doc.page.margins.left;
  const top = doc.page.margins.top - 20;
  if (fs.existsSync(LOGO_PATH)) doc.image(LOGO_PATH, left, top, { height: 48 });
  doc
    .fillColor(COLORS.ink)
    .font("Helvetica-Bold")
    .fontSize(13)
    .text(pdfSafe(institution.name), left + 60, top + 6, { width: contentWidth(doc) - 60 });
  doc.font("Helvetica").fontSize(9).fillColor(COLORS.soft).text(subtitle, left + 60, doc.y + 2, { width: contentWidth(doc) - 60 });
  const lineY = top + 58;
  doc.moveTo(left, lineY).lineTo(left + contentWidth(doc), lineY).lineWidth(1.5).strokeColor(COLORS.teal).stroke();
  doc.x = left;
  doc.y = lineY + 16;
}

function sectionTitle(doc, title) {
  ensureSpace(doc, 50);
  doc.moveDown(0.6);
  doc.font("Helvetica-Bold").fontSize(11).fillColor(COLORS.teal).text(title.toUpperCase(), doc.page.margins.left, doc.y, { characterSpacing: 0.6 });
  doc.moveDown(0.35);
  doc.fillColor(COLORS.ink);
}

/** Two-column label/value grid. */
function detailsGrid(doc, rows) {
  const left = doc.page.margins.left;
  const colW = contentWidth(doc) / 2;
  for (let i = 0; i < rows.length; i += 2) {
    const pair = rows.slice(i, i + 2);
    const heights = pair.map(([, v]) => doc.font("Helvetica").fontSize(10).heightOfString(pdfSafe(v), { width: colW - 14 }) + 16);
    const rowH = Math.max(...heights);
    ensureSpace(doc, rowH + 4);
    const y = doc.y;
    pair.forEach(([label, value], j) => {
      const x = left + j * colW;
      doc.font("Helvetica").fontSize(7.5).fillColor(COLORS.soft).text(label.toUpperCase(), x, y, { width: colW - 14, characterSpacing: 0.5 });
      doc.font("Helvetica").fontSize(10).fillColor(COLORS.ink).text(pdfSafe(value), x, y + 11, { width: colW - 14 });
    });
    doc.y = y + rowH + 2;
  }
  doc.x = left;
}

function paragraph(doc, text, opts = {}) {
  doc
    .font(opts.bold ? "Helvetica-Bold" : "Helvetica")
    .fontSize(opts.size || 10)
    .fillColor(opts.color || COLORS.ink)
    .text(pdfSafe(text), doc.page.margins.left, doc.y, { width: contentWidth(doc), lineGap: 2.5, align: opts.align || "left" });
}

function addFooters(doc, caseId) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0; // allow writing in the footer area without adding a page
    const y = doc.page.height - 40;
    doc.moveTo(doc.page.margins.left, y - 8).lineTo(doc.page.width - doc.page.margins.right, y - 8).lineWidth(0.5).strokeColor(COLORS.line).stroke();
    doc.font("Helvetica").fontSize(7.5).fillColor(COLORS.soft);
    doc.text(`CONFIDENTIAL — HRS-UOK · ${caseId}`, doc.page.margins.left, y, { lineBreak: false });
    doc.text(`Page ${i - range.start + 1} of ${range.count}`, doc.page.margins.left, y, { width: contentWidth(doc), align: "right", lineBreak: false });
    doc.page.margins.bottom = bottom;
  }
}

async function loadCase(caseId) {
  if (!/^HRS-\d{4}-\d+$/.test(caseId)) throw AppError.notFound("Complaint not found.");
  const complaint = await Complaint.findOne({ caseId }).lean();
  if (!complaint) throw AppError.notFound("Complaint not found.");
  return complaint;
}

function filedByText(c) {
  if (c.filedBy?.anonymous) return "Anonymous (identity withheld)";
  return `${c.filedBy?.name || "—"}${c.filedBy?.regNumber ? ` (${c.filedBy.regNumber})` : ""}`;
}

// =======================================================================
// Case summary
// =======================================================================

async function buildCaseSummary(caseId, viewer) {
  const raw = await loadCase(caseId);
  const c = hecPolicy.redactComplaintForViewer(raw, viewer);
  const { institution, sla } = await settingsService.getSettings();

  // Decrypt embeddable photos up front.
  const photos = [];
  for (const item of raw.evidence || []) {
    if (item.fileId && EMBEDDABLE_IMAGES.includes(item.mimeType)) {
      try {
        photos.push({ item, buffer: await evidenceService.readEvidenceBuffer(raw.caseId, item) });
      } catch {
        photos.push({ item, buffer: null });
      }
    }
  }

  const pdf = await render((doc) => {
    letterhead(doc, institution, `Harassment Reporting System · ${institution.policyReference}`);

    doc.font("Helvetica-Bold").fontSize(20).fillColor(COLORS.ink).text("Case Summary", doc.page.margins.left, doc.y);
    doc.font("Helvetica").fontSize(12).fillColor(COLORS.teal).text(c.caseId);
    doc.moveDown(0.2);
    doc
      .fontSize(8.5)
      .fillColor(COLORS.soft)
      .text(`Generated ${fmtDateTime(new Date())} by ${pdfSafe(viewer?.name)} (${viewer?.role}). Contains confidential information — do not share outside the inquiry process.`);

    // ---- Details
    sectionTitle(doc, "Case details");
    const remaining = hecPolicy.daysBetween(new Date(), c.deadline);
    const open = [COMPLAINT_STATUS.PENDING_REVIEW, COMPLAINT_STATUS.UNDER_INVESTIGATION, COMPLAINT_STATUS.OVERDUE].includes(c.status);
    detailsGrid(doc, [
      ["Status", c.status],
      ["Priority", c.priority],
      ["Category", c.category],
      ["Department", c.department],
      ["Filed by", filedByText(c)],
      ["Filed against", `${c.filedAgainst?.role || "—"}${c.filedAgainst?.name ? ` — ${c.filedAgainst.name}` : ""}`],
      ["Date filed", fmtDate(c.dateFiled)],
      [
        `Investigation deadline (${sla.investigationDays} days)`,
        `${fmtDate(c.deadline)}${open ? (remaining < 0 ? ` — ${Math.abs(remaining)} days overdue` : ` — ${remaining} days left`) : ""}`,
      ],
      ["Assigned committee", c.committee],
      ["Decision date", fmtDate(c.decisionDate)],
      ["Recorded outcome", c.outcome || (c.caseOutcomeCode ? c.caseOutcomeCode.replace(/_/g, " ") : "Not yet decided")],
      ["Appeal", c.appeal?.filed ? `Filed ${fmtDate(c.appeal.filedAt)}${c.appeal.reason ? ` — ${c.appeal.reason}` : ""}` : "None"],
    ]);

    // ---- Description
    sectionTitle(doc, "Description of the incident");
    paragraph(doc, c.description);

    // ---- Evidence list
    const evidence = raw.evidence || [];
    sectionTitle(doc, `Evidence on file (${evidence.length})`);
    if (evidence.length === 0) {
      paragraph(doc, "No evidence was attached to this complaint.", { color: COLORS.soft });
    } else {
      let figure = 0;
      evidence.forEach((e, i) => {
        const isPhoto = e.fileId && EMBEDDABLE_IMAGES.includes(e.mimeType);
        if (isPhoto) figure += 1;
        const meta = e.fileId
          ? `${kindLabel(e.mimeType)} · ${fmtSize(e.size)} · uploaded ${fmtDate(e.uploadedAt)}${isPhoto ? ` · see Figure ${figure}` : ""}${
              e.mimeType?.startsWith("image/") && !isPhoto ? " · this image format can't be embedded, open it in the portal" : ""
            }`
          : "Described in the report — no file was uploaded";
        ensureSpace(doc, 34);
        doc.font("Helvetica-Bold").fontSize(10).fillColor(COLORS.ink).text(`${i + 1}. ${pdfSafe(e.label)}`, doc.page.margins.left, doc.y, { width: contentWidth(doc) });
        doc.font("Helvetica").fontSize(8.5).fillColor(COLORS.soft).text(meta, { width: contentWidth(doc) });
        doc.moveDown(0.35);
      });
    }

    // ---- Timeline
    sectionTitle(doc, "Case timeline");
    const left = doc.page.margins.left;
    for (const t of c.timeline || []) {
      const noteH = doc.font("Helvetica").fontSize(9.5).heightOfString(pdfSafe(t.note), { width: contentWidth(doc) - 150 });
      ensureSpace(doc, noteH + 10);
      const y = doc.y;
      doc.font("Helvetica").fontSize(8.5).fillColor(COLORS.soft).text(fmtDate(t.date), left, y, { width: 70 });
      doc.text(pdfSafe(t.actor), left + 72, y, { width: 74 });
      doc.font("Helvetica").fontSize(9.5).fillColor(COLORS.ink).text(pdfSafe(t.note), left + 150, y, { width: contentWidth(doc) - 150 });
      doc.y = Math.max(doc.y, y + 12) + 5;
    }

    // ---- Photo appendix
    if (photos.length) {
      doc.addPage();
      doc.font("Helvetica-Bold").fontSize(14).fillColor(COLORS.ink).text("Appendix — Evidence photos", left, doc.y);
      doc.moveDown(0.5);
      const maxW = contentWidth(doc);
      const maxH = 300;
      photos.forEach(({ item, buffer }, i) => {
        ensureSpace(doc, maxH + 40);
        const y = doc.y;
        if (buffer) {
          try {
            const img = doc.openImage(buffer);
            const scale = Math.min(maxW / img.width, maxH / img.height, 1);
            const w = img.width * scale;
            const h = img.height * scale;
            doc.rect(left, y, maxW, h + 12).fillColor(COLORS.alt).fill();
            doc.image(img, left + (maxW - w) / 2, y + 6, { width: w, height: h });
            doc.y = y + h + 18;
          } catch {
            doc.font("Helvetica").fontSize(9).fillColor(COLORS.red).text("This image could not be rendered.", left, y);
          }
        } else {
          doc.font("Helvetica").fontSize(9).fillColor(COLORS.red).text("This image could not be loaded from storage.", left, y);
        }
        doc
          .font("Helvetica")
          .fontSize(8.5)
          .fillColor(COLORS.soft)
          .text(`Figure ${i + 1}: ${pdfSafe(item.label)} (${fmtSize(item.size)}, uploaded ${fmtDate(item.uploadedAt)})`, left, doc.y, { width: maxW });
        doc.moveDown(1);
      });
    }

    addFooters(doc, c.caseId);
  });

  await audit.record(viewer, "complaint.summary_generated", "Complaint", raw.caseId);
  return { buffer: pdf, filename: `${raw.caseId}-case-summary.pdf` };
}

// =======================================================================
// Decision letter
// =======================================================================

const OUTCOME_FINDINGS = {
  upheld:
    "The complaint has been UPHELD. Having heard both parties and reviewed the evidence, the committee finds, on the balance of probabilities, that the conduct complained of occurred and constitutes a violation of the policy.",
  no_violation:
    "The complaint has NOT been upheld. Having heard both parties and reviewed the evidence, the committee finds that, on the balance of probabilities, a violation of the policy has not been established.",
};

async function buildDecisionLetter(caseId, viewer) {
  const raw = await loadCase(caseId);
  const decided = [COMPLAINT_STATUS.RESOLVED, COMPLAINT_STATUS.APPEAL_IN_REVIEW].includes(raw.status);
  if (!decided) {
    throw AppError.badRequest("A decision letter can only be issued after the committee has recorded its decision.");
  }

  const c = hecPolicy.redactComplaintForViewer(raw, viewer);
  const { institution, sla } = await settingsService.getSettings();
  const committee = await Committee.findOne({ name: raw.committee }).lean();
  const decisionDate = raw.decisionDate || raw.updatedAt;
  const appealDeadline = hecPolicy.addDays(decisionDate, sla.appealDays);

  const pdf = await render((doc) => {
    letterhead(doc, institution, `${committee?.name || "Inquiry Committee"} · Harassment Reporting System`);
    const left = doc.page.margins.left;
    const w = contentWidth(doc);

    const y0 = doc.y;
    doc.font("Helvetica").fontSize(10).fillColor(COLORS.ink);
    doc.text(`Ref: ${c.caseId}`, left, y0);
    doc.text(`Date: ${fmtDate(decisionDate)}`, left, y0, { width: w, align: "right" });
    doc.moveDown(1.2);

    doc.font("Helvetica-Bold").text("To:", left, doc.y);
    doc.font("Helvetica").text(
      c.filedBy?.anonymous ? "The Complainant (anonymous — delivered through the HRS-UOK portal)" : pdfSafe(filedByText(c)),
      { width: w }
    );
    doc.moveDown(1);

    doc.font("Helvetica-Bold").fontSize(11).text(`Subject: Decision on Complaint ${c.caseId}`, { width: w });
    doc.moveDown(0.8);

    paragraph(
      doc,
      `This letter communicates the decision of ${committee?.name || raw.committee} on the complaint registered on ${fmtDate(
        c.dateFiled
      )} under the ${institution.policyReference} (category: ${c.category}; department: ${c.department}; respondent: ${
        c.filedAgainst?.role || "—"
      }).`
    );
    doc.moveDown(0.7);

    paragraph(doc, "Finding", { bold: true });
    paragraph(doc, OUTCOME_FINDINGS[raw.caseOutcomeCode] || "The committee has concluded its inquiry and recorded its decision as set out below.");
    if (c.outcome) {
      doc.moveDown(0.5);
      paragraph(doc, `Recorded outcome: ${c.outcome}`);
    }
    // Who made the decision: how many members, with designations.
    const decidedBy = raw.decidedBy?.members?.length ? raw.decidedBy : null;
    if (decidedBy) {
      const n = decidedBy.count || decidedBy.members.length;
      doc.moveDown(0.7);
      paragraph(
        doc,
        `Decision made by ${n} committee member${n === 1 ? "" : "s"}${
          decidedBy.method === "unanimous-panel" ? " (unanimous)" : decidedBy.method === "majority-panel" ? ` (majority of ${decidedBy.panelSize || n + (decidedBy.dissent?.length || 0)}, HEC Policy §8.7)` : ""
        }${decidedBy.committee ? ` of ${decidedBy.committee}` : ""}`,
        { bold: true }
      );
      decidedBy.members.forEach((m, i) => paragraph(doc, `${i + 1}. ${require("./decisionRecord.service").memberText(m)}`));
      if (decidedBy.dissent?.length) {
        doc.moveDown(0.4);
        paragraph(doc, "Dissent recorded:", { bold: true });
        decidedBy.dissent.forEach((m) =>
          paragraph(doc, pdfSafe(`${require("./decisionRecord.service").memberText(m)}${m.reason ? ` — ${m.reason}` : ""}`))
        );
      }
    }
    doc.moveDown(0.7);

    paragraph(doc, "Right of appeal", { bold: true });
    paragraph(
      doc,
      `Either party may appeal against this decision to the Senior Review Panel within ${sla.appealDays} days of the date of this letter, i.e. on or before ${fmtDate(
        appealDeadline
      )}. Appeals are submitted through the HRS-UOK portal under "My reports". Appeals received after this date cannot be considered.`
    );
    if (raw.appeal?.filed) {
      doc.moveDown(0.4);
      paragraph(doc, `Note: an appeal against this decision was filed on ${fmtDate(raw.appeal.filedAt)} and is under review.`, { color: COLORS.teal });
    }
    doc.moveDown(0.7);

    paragraph(doc, "Confidentiality and protection", { bold: true });
    paragraph(
      doc,
      "The contents of this letter and the inquiry are confidential and must not be disclosed except as required by the inquiry or appeal process. Any retaliation against a complainant or witness is a separate and serious violation of the policy and should be reported immediately."
    );
    doc.moveDown(0.7);
    paragraph(doc, `For support, contact the counselling centre at ${institution.counsellingContact} or the HRS office at ${institution.supportEmail}.`, {
      color: COLORS.soft,
      size: 9,
    });

    // Signatures
    ensureSpace(doc, decidedBy ? 110 + Math.ceil((decidedBy.members.length + 1) / 2) * 70 : 110);
    doc.moveDown(3);
    const sy = doc.y;
    const colW = w / 2 - 20;
    const chair = committee?.members?.find((m) => /chair/i.test(m.role || ""))?.name || committee?.chair || "Chairperson";
    // One signature line per member who made the decision (name, designation,
    // committee role), then the Registrar; otherwise Chair + Administrator.
    const signers = decidedBy
      ? [
          ...decidedBy.members.map((m) => [pdfSafe(m.name), [m.designation, `${m.committeeRole || "Member"}, ${decidedBy.committee || committee?.name || raw.committee}`].filter(Boolean).join("\n")]),
          ["Registrar", "Office of the Registrar"],
        ]
      : [[pdfSafe(chair), `Chairperson, ${committee?.name || raw.committee}`], ["Registrar", "Office of the Registrar"]];
    let rowY = sy;
    signers.forEach(([name, title], i) => {
      const col = i % 2;
      if (i > 0 && col === 0) {
        rowY += 70;
        if (rowY + 50 > doc.page.height - doc.page.margins.bottom) {
          doc.addPage();
          rowY = doc.page.margins.top + 30;
        }
      }
      const x = left + col * (colW + 40);
      doc.moveTo(x, rowY).lineTo(x + colW, rowY).lineWidth(0.7).strokeColor(COLORS.ink).stroke();
      doc.font("Helvetica-Bold").fontSize(10).fillColor(COLORS.ink).text(name, x, rowY + 6, { width: colW });
      doc.font("Helvetica").fontSize(9).fillColor(COLORS.soft).text(pdfSafe(title), x, doc.y, { width: colW });
    });

    addFooters(doc, c.caseId);
  });

  await audit.record(viewer, "complaint.decision_letter_generated", "Complaint", raw.caseId);
  return { buffer: pdf, filename: `${raw.caseId}-decision-letter.pdf` };
}

module.exports = {
  buildCaseSummary,
  buildDecisionLetter,
  // Shared with solutionPdf.service.js (AI-suggested solution PDF).
  _internal: { pdfSafe, render, letterhead, sectionTitle, detailsGrid, paragraph, addFooters, ensureSpace, contentWidth, fmtDate, fmtDateTime, filedByText, COLORS },
};
