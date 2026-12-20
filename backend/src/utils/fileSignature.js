// -----------------------------------------------------------------------
// Checks that an uploaded file's CONTENT matches its type, using the first
// bytes of the file ("magic numbers"). The browser-reported type and the
// file name are easy to fake — e.g. a web page or a program renamed to
// photo.jpg — so evidence is only stored when its bytes agree.
// -----------------------------------------------------------------------

const has = (buf, bytes, offset = 0) => buf.length >= offset + bytes.length && bytes.every((b, i) => buf[offset + i] === b);
const ascii = (buf, text, offset = 0) => buf.length >= offset + text.length && buf.toString("latin1", offset, offset + text.length) === text;

const isFtyp = (b) => ascii(b, "ftyp", 4); // ISO media: MP4, MOV, M4A, HEIC
const isEbml = (b) => has(b, [0x1a, 0x45, 0xdf, 0xa3]); // WebM / Matroska
const isRiff = (b, kind) => ascii(b, "RIFF") && ascii(b, kind, 8);
const isMp3 = (b) => ascii(b, "ID3") || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);
const isAac = (b) => (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) || ascii(b, "ADIF") || ascii(b, "ID3");

const CHECKS = {
  "image/jpeg": (b) => has(b, [0xff, 0xd8, 0xff]),
  "image/png": (b) => has(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  "image/gif": (b) => ascii(b, "GIF87a") || ascii(b, "GIF89a"),
  "image/webp": (b) => isRiff(b, "WEBP"),
  "image/heic": isFtyp,
  "image/heif": isFtyp,
  "application/pdf": (b) => b.subarray(0, 1024).includes(Buffer.from("%PDF-")),
  "application/msword": (b) => has(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": (b) => has(b, [0x50, 0x4b, 0x03, 0x04]),
  // Plain text: no binary bytes, and not a web page or script in disguise.
  "text/plain": (b) =>
    !b.subarray(0, 8192).includes(0) && !/^\s*(<\s*(!doctype|html|script|svg|iframe|object)|<\?xml)/i.test(b.subarray(0, 512).toString("utf8")),
  "audio/mpeg": isMp3,
  "audio/mp4": isFtyp,
  "audio/x-m4a": isFtyp,
  "audio/wav": (b) => isRiff(b, "WAVE"),
  "audio/x-wav": (b) => isRiff(b, "WAVE"),
  "audio/ogg": (b) => ascii(b, "OggS"),
  "audio/aac": isAac,
  "audio/webm": isEbml,
  "video/webm": isEbml,
  "video/mp4": isFtyp,
  "video/quicktime": (b) => isFtyp(b) || ["moov", "mdat", "wide", "free", "skip"].some((t) => ascii(b, t, 4)),
};

/** True when the bytes look like the claimed type. Unknown types are refused. */
function contentMatches(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return false;
  const check = CHECKS[mimeType];
  return check ? Boolean(check(buffer)) : false;
}

module.exports = { contentMatches, _CHECKS: CHECKS };
