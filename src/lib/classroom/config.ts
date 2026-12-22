/**
 * Constants and small pure helpers for the classroom workstream. No server-only imports: client components use this too.
 */

/** Size of one upload chunk the browser sends (resumable upload). */
export const CHUNK_BYTES = 2 * 1024 * 1024;
/** The server refuses any single chunk larger than this. */
export const MAX_CHUNK_BYTES = 8 * 1024 * 1024;
/** Hard ceiling for one file, whatever a request says (MB). */
export const HARD_MAX_MB = 500;
export const HARD_MAX_FILES = 10;
/** Stale partial uploads are removed after this long without a new chunk. */
export const STALE_UPLOAD_MS = 24 * 60 * 60 * 1000;

export const QUESTION_MAX_FILES = 3;
export const QUESTION_MAX_MB = 25;
export const QUESTION_TYPES = ["pdf", "docx", "pptx", "xlsx", "jpg", "png", "zip"];

/** Every type a staff member may allow. */
export const SELECTABLE_TYPES: { ext: string; label: string }[] = [
  { ext: "pdf", label: "PDF" },
  { ext: "docx", label: "Word (DOCX)" },
  { ext: "pptx", label: "PowerPoint (PPTX)" },
  { ext: "xlsx", label: "Excel (XLSX)" },
  { ext: "jpg", label: "Photo (JPG)" },
  { ext: "png", label: "Image (PNG)" },
  { ext: "zip", label: "ZIP" },
  { ext: "mp4", label: "Video (MP4)" },
];

/** Name of the signed cookie that binds a USN to a request code. */
export const studentCookieName = (code: string) => `stu_${code}`;

export const UPLOAD_ID_RE = /^[a-f0-9]{48}$/;

/** `<input type="datetime-local">` value (IST wall clock) from a Date. */
export function toIstInput(d: Date): string {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
}

/** A `datetime-local` value typed in IST to a real Date; null when it is not a valid date and time. */
export function parseIstInput(v: string): Date | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2})?$/.exec(v.trim());
  if (!m) return null;
  const d = new Date(`${m[1]}T${m[2]}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** A file name that is safe inside a Content-Disposition header, a ZIP entry and a CSV cell. */
export function safeName(name: string): string {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^[._]+/, "")
    .slice(0, 120);
  return cleaned || "file";
}

/** USN_CODE_vN.ext (CLS-5). Later files of the same submission get `-2`, `-3`. */
export function submissionDownloadName(opts: { usn: string; code: string; version: number; order: number; storedPath: string }): string {
  const ext = opts.storedPath.includes(".") ? opts.storedPath.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  const base = `${safeName(opts.usn)}_${safeName(opts.code)}_v${opts.version}${opts.order > 0 ? `-${opts.order + 1}` : ""}`;
  return ext ? `${base}.${ext}` : base;
}

export const deviceLabel = (d: string | null | undefined) => (d === "mobile" ? "Phone" : d === "tablet" ? "Tablet" : d === "desktop" ? "Computer" : "Unknown");
