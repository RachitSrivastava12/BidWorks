/** Upload validation: extension allow-list + magic-byte sniffing + size limit. */
export const ALLOWED_TYPES: Record<string, { mime: string; magic?: (b: Buffer) => boolean }> = {
  pdf: { mime: "application/pdf", magic: (b) => b.subarray(0, 5).toString("latin1") === "%PDF-" },
  png: { mime: "image/png", magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  jpg: { mime: "image/jpeg", magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  jpeg: { mime: "image/jpeg", magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", magic: isZip },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", magic: isZip },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", magic: isZip },
  dwg: { mime: "application/acad", magic: (b) => b.subarray(0, 4).toString("latin1") === "AC10" },
  csv: { mime: "text/csv", magic: isText },
  txt: { mime: "text/plain", magic: isText },
};

function isZip(b: Buffer) {
  return b[0] === 0x50 && b[1] === 0x4b && (b[2] === 0x03 || b[2] === 0x05) && (b[3] === 0x04 || b[3] === 0x06);
}

function isText(b: Buffer) {
  const sample = b.subarray(0, 4096);
  return !sample.includes(0);
}

export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  return base.replace(/[^\w.\- ()]+/g, "_").replace(/^\.+/, "").slice(0, 150) || "file";
}

export function validateUpload(fileName: string, bytes: Buffer, maxMb: number): { ok: true; ext: string; mime: string } | { ok: false; error: string } {
  if (bytes.length === 0) return { ok: false, error: "File is empty" };
  if (bytes.length > maxMb * 1024 * 1024) return { ok: false, error: `File exceeds the ${maxMb} MB limit` };
  const ext = (fileName.split(".").pop() ?? "").toLowerCase();
  const rule = ALLOWED_TYPES[ext];
  if (!rule) return { ok: false, error: `File type .${ext || "?"} is not allowed. Allowed: ${Object.keys(ALLOWED_TYPES).join(", ")}` };
  if (rule.magic && !rule.magic(bytes)) return { ok: false, error: `File content does not match the .${ext} extension` };
  return { ok: true, ext, mime: rule.mime };
}
