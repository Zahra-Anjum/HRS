const multer = require("multer");
const env = require("../config/env");
const AppError = require("../utils/AppError");

// Memory storage: the buffer is encrypted by evidence.service before it is
// written, so the plaintext file never lands on disk.
const evidenceUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.evidence.maxFileMb * 1024 * 1024,
    files: env.evidence.maxFilesPerUpload,
  },
});

/** Accepts up to N files on the "files" field and turns multer errors into clean 400s. */
function uploadEvidenceFiles(req, res, next) {
  evidenceUpload.array("files", env.evidence.maxFilesPerUpload)(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      const messages = {
        LIMIT_FILE_SIZE: `Each file must be ${env.evidence.maxFileMb}MB or smaller.`,
        LIMIT_FILE_COUNT: `You can upload up to ${env.evidence.maxFilesPerUpload} files at a time.`,
        LIMIT_UNEXPECTED_FILE: 'Files must be sent in the "files" field.',
      };
      return next(AppError.badRequest(messages[err.code] || err.message));
    }
    next(err);
  });
}

module.exports = { uploadEvidenceFiles };
