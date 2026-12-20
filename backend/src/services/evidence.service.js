// -----------------------------------------------------------------------
// Evidence service — real file uploads (photos, PDFs, documents, recordings)
//
//  * Files are encrypted with AES-256-GCM before they touch the disk, so
//    the "encrypted evidence vault" promised on the landing page is real.
//  * Files are NEVER served statically. They can only be streamed back
//    through GET /api/complaints/:id/evidence/:fileId, which checks who
//    is asking (Registrar, Committee member, or the reporter who filed it).
//  * Anonymous reporters: their user id is never stored on the complaint,
//    so "is this the owner?" can't be checked later. Instead, when a
//    complaint is created the API hands back a short-lived, case-bound
//    upload token. Holding that token proves "I just filed this case"
//    without the database ever linking the case to a person.
// -----------------------------------------------------------------------

const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");

const env = require("../config/env");
const Complaint = require("../models/Complaint");
const AppError = require("../utils/AppError");
const audit = require("./audit.service");
const { ROLES } = require("../config/constants");

const UPLOAD_TOKEN_AUDIENCE = "evidence-upload";

// Explicit allow-list. SVG and HTML are deliberately excluded because they
// can carry scripts.
const MIME_BY_EXT = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".heic": "image/heic",
  ".heif": "image/heif",
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".aac": "audio/aac",
  ".weba": "audio/webm",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
};
const ALLOWED_MIME = new Set([...Object.values(MIME_BY_EXT), "audio/x-wav", "audio/x-m4a", "audio/webm"]);

/** Returns the canonical MIME type for an upload, or null if it's not allowed. */
function resolveMimeType(originalName, reportedMime) {
  if (ALLOWED_MIME.has(reportedMime)) return reportedMime;
  return MIME_BY_EXT[path.extname(originalName || "").toLowerCase()] || null;
}

/** Multer/busboy decode multipart filenames as latin1; recover UTF-8 (e.g. Urdu names). */
function cleanOriginalName(name) {
  let out = String(name || "file");
  try {
    const utf8 = Buffer.from(out, "latin1").toString("utf8");
    if (!utf8.includes("\uFFFD")) out = utf8;
  } catch {
    // keep as-is
  }
  out = path.basename(out).replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return (out || "file").slice(0, 200);
}

// ---------------------------------------------------------------------
// Encryption at rest
// ---------------------------------------------------------------------

const KEY = crypto.createHash("sha256").update(env.evidence.encryptionKey).digest(); // 32 bytes

/** Layout on disk: [12-byte IV][16-byte auth tag][ciphertext] */
function encrypt(buffer) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", KEY, iv);
  const ciphertext = Buffer.concat([cipher.update(buffer), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
}

function decrypt(payload) {
  const iv = payload.subarray(0, 12);
  const tag = payload.subarray(12, 28);
  const ciphertext = payload.subarray(28);
  const decipher = crypto.createDecipheriv("aes-256-gcm", KEY, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function caseDir(caseId) {
  // caseId is validated against /^HRS-\d{4}-\d+$/ before we get here, but
  // basename() is a second guard against any path traversal.
  return path.join(env.evidence.dir, path.basename(caseId));
}

// ---------------------------------------------------------------------
// Upload tokens (lets anonymous reporters attach files to the case they
// just filed, without the DB recording who they are)
// ---------------------------------------------------------------------

function issueUploadToken(caseId) {
  return jwt.sign({ sub: caseId }, env.jwt.accessSecret, {
    audience: UPLOAD_TOKEN_AUDIENCE,
    expiresIn: env.evidence.uploadTokenExpiresIn,
  });
}

function isValidUploadToken(token, caseId) {
  if (!token) return false;
  try {
    const payload = jwt.verify(token, env.jwt.accessSecret, { audience: UPLOAD_TOKEN_AUDIENCE, algorithms: ["HS256"] });
    return payload.sub === caseId;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------
// Use cases
// ---------------------------------------------------------------------

async function findComplaint(caseId) {
  if (!/^HRS-\d{4}-\d+$/.test(caseId)) throw AppError.notFound("Complaint not found.");
  const complaint = await Complaint.findOne({ caseId });
  if (!complaint) throw AppError.notFound("Complaint not found.");
  return complaint;
}

function isOwner(complaint, viewer) {
  return Boolean(
    !complaint.filedBy?.anonymous &&
      complaint.filedBy?.user &&
      viewer?.id &&
      String(complaint.filedBy.user) === String(viewer.id)
  );
}

/**
 * Attach uploaded files to a complaint.
 * @param {string} caseId
 * @param {Array<{originalname:string, mimetype:string, size:number, buffer:Buffer}>} files - from multer memoryStorage
 * @param {{id,name,role}} actor - signed-in user
 * @param {string} [uploadToken] - from the create-complaint response
 */
async function addEvidenceFiles(caseId, files, actor, uploadToken) {
  if (!files || files.length === 0) throw AppError.badRequest("Choose at least one file to upload.");

  const complaint = await findComplaint(caseId);

  const allowed =
    isValidUploadToken(uploadToken, complaint.caseId) || isOwner(complaint, actor) || actor?.role === ROLES.ADMIN;
  if (!allowed) throw AppError.forbidden("You can't add evidence to this complaint.");

  const existingFiles = complaint.evidence.filter((e) => e.fileId).length;
  if (existingFiles + files.length > env.evidence.maxFilesPerCase) {
    throw AppError.badRequest(`A case can hold at most ${env.evidence.maxFilesPerCase} evidence files.`);
  }

  // Validate everything first so a bad file doesn't leave half the batch on disk.
  const prepared = files.map((f) => {
    const originalName = cleanOriginalName(f.originalname);
    const mimeType = resolveMimeType(originalName, f.mimetype);
    if (!mimeType) {
      throw AppError.badRequest(
        `"${originalName}" isn't a supported file type. Use images, PDF, Word, text, audio, or video files.`
      );
    }
    // The bytes must match the type: a renamed web page or program is refused.
    if (!require("../utils/fileSignature").contentMatches(f.buffer, mimeType)) {
      throw AppError.badRequest(
        `"${originalName}" is empty or its contents don't match its file type, so it wasn't uploaded. Save it again as a normal photo, PDF, Word, audio or video file.`
      );
    }
    return { originalName, mimeType, size: f.size, buffer: f.buffer };
  });

  const dir = caseDir(complaint.caseId);
  await fsp.mkdir(dir, { recursive: true });

  const now = new Date();
  const written = [];
  try {
    for (const f of prepared) {
      const fileId = crypto.randomUUID();
      const storedName = `${fileId}.enc`;
      await fsp.writeFile(path.join(dir, storedName), encrypt(f.buffer));
      written.push(storedName);
      complaint.evidence.push({
        label: f.originalName,
        url: `/complaints/${complaint.caseId}/evidence/${fileId}`,
        uploadedAt: now,
        fileId,
        storedName,
        mimeType: f.mimeType,
        size: f.size,
      });
    }

    complaint.timeline.push({
      date: now,
      actor: "System",
      note: `${prepared.length} evidence file${prepared.length === 1 ? "" : "s"} attached to the case file.`,
    });
    await complaint.save();
  } catch (err) {
    // Roll back files written in this batch if the DB save failed.
    await Promise.all(written.map((n) => fsp.unlink(path.join(dir, n)).catch(() => {})));
    throw err;
  }

  // Don't tie an anonymous case to a user id in the audit log either.
  const auditActor = complaint.filedBy?.anonymous ? { name: "Anonymous reporter", role: "Reporter" } : actor;
  await audit.record(auditActor, "complaint.evidence_added", "Complaint", complaint.caseId, {
    files: prepared.map((f) => ({ name: f.originalName, type: f.mimeType, size: f.size })),
  });

  return complaint.evidence.filter((e) => e.fileId).map(publicEvidence);
}

/**
 * Who may open evidence files: the Registrar, a member of the committee (or
 * review panel) handling this case, or the named reporter. A member of
 * another committee may not (HEC Policy §9).
 */
async function canViewEvidenceFiles(complaint, viewer) {
  if (viewer?.role === ROLES.ADMIN) return true;
  if (viewer?.role === ROLES.COMMITTEE_MEMBER) return require("./caseAccess.service").canSeeCase(complaint, viewer);
  return isOwner(complaint, viewer);
}

/** Decrypts one stored evidence item. Also used by the case-summary PDF. */
async function readEvidenceBuffer(caseId, item) {
  const filePath = path.join(caseDir(caseId), path.basename(item.storedName || ""));
  if (!item.storedName || !fs.existsSync(filePath)) throw AppError.notFound("Evidence file is missing from storage.");
  try {
    return decrypt(await fsp.readFile(filePath));
  } catch {
    throw new AppError(
      "This file couldn't be decrypted. Check that EVIDENCE_ENCRYPTION_KEY hasn't changed.",
      500,
      "EVIDENCE_DECRYPT_FAILED"
    );
  }
}

/** Returns { buffer, mimeType, name, size } for a single decrypted file. */
async function getEvidenceFile(caseId, fileId, viewer) {
  const complaint = await findComplaint(caseId);
  if (!(await canViewEvidenceFiles(complaint, viewer))) {
    throw AppError.forbidden("You do not have access to this evidence.");
  }

  const item = complaint.evidence.find((e) => e.fileId && e.fileId === fileId);
  if (!item) throw AppError.notFound("Evidence file not found.");

  const buffer = await readEvidenceBuffer(complaint.caseId, item);

  if (viewer?.role === ROLES.ADMIN || viewer?.role === ROLES.COMMITTEE_MEMBER) {
    await audit.record(viewer, "complaint.evidence_viewed", "Complaint", complaint.caseId, { fileId, name: item.label });
  }

  return { buffer, mimeType: item.mimeType || "application/octet-stream", name: item.label, size: buffer.length };
}

function publicEvidence(e) {
  return { label: e.label, url: e.url, uploadedAt: e.uploadedAt, fileId: e.fileId, mimeType: e.mimeType, size: e.size };
}

module.exports = {
  MIME_BY_EXT,
  resolveMimeType,
  issueUploadToken,
  addEvidenceFiles,
  getEvidenceFile,
  canViewEvidenceFiles,
  readEvidenceBuffer,
  // exported for tests
  _internal: { encrypt, decrypt, cleanOriginalName, isValidUploadToken },
};
