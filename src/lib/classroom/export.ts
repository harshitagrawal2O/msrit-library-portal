import "server-only";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { ZipArchive } from "archiver";
import { resolveStored } from "@/lib/storage";
import { deviceLabel, safeName } from "./config";
import { getTracker, type RequestFull, type TrackerRow } from "./queries";

const IST = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

/** A CSV cell that cannot turn into a spreadsheet formula. */
function cell(v: string | number | null | undefined): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CLS-8: the tracker as CSV (UTF-8 with a BOM so Excel opens it correctly). Permission is the caller's job. */
export async function trackerCsv(full: RequestFull): Promise<string> {
  const rows = await getTracker(full);
  const head = ["USN", "Status", "Versions", "Latest version", "Files (original names)", "Received (IST)", "Late", "Device", "IP", "Receipt code", "Still enrolled"];
  const lines = [head.map(cell).join(",")];
  for (const r of rows) {
    const v = r.versions[0];
    lines.push(
      [
        r.usn,
        r.status === "pending" ? "Not submitted" : r.status === "late" ? "Late" : "Submitted",
        r.versions.length,
        v ? `v${v.version}` : "",
        v ? v.files.map((f) => f.originalName).join("; ") : "",
        v ? IST.format(v.receivedAt) : "",
        v ? (v.isLate ? "Yes" : "No") : "",
        v ? deviceLabel(v.device) : "",
        v?.ip ?? "",
        v?.receiptCode ?? "",
        r.enrolled ? "Yes" : "No",
      ]
        .map(cell)
        .join(","),
    );
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

/**
 * Stream every file of a request as a ZIP (CLS-5). Entry names are USN_CODE_vN.ext, built from database values, never
 * from the uploaded file names. latestOnly keeps only each USN's newest version. Permission is the caller's job.
 */
export async function submissionZipResponse(full: RequestFull, opts: { latestOnly: boolean; only?: Set<string> }, rows?: TrackerRow[]): Promise<Response> {
  const tracker = rows ?? (await getTracker(full));
  const archive = new ZipArchive({ zlib: { level: 6 } });
  const used = new Set<string>();
  let count = 0;
  for (const r of tracker) {
    const versions = opts.latestOnly ? r.versions.slice(0, 1) : r.versions.slice().reverse();
    for (const v of versions) {
      for (const f of v.files) {
        if (opts.only && !opts.only.has(f.mediaId)) continue;
        let abs: string;
        try {
          abs = resolveStored(f.storedPath);
          if (!(await stat(abs)).isFile()) continue;
        } catch {
          continue; // a file missing on disk is skipped, not fatal
        }
        let name = safeName(f.downloadName);
        for (let i = 2; used.has(name.toLowerCase()); i++) name = safeName(f.downloadName).replace(/(\.[^.]*)?$/, `_${i}$1`);
        used.add(name.toLowerCase());
        archive.file(abs, { name });
        count++;
      }
    }
  }
  archive.on("warning", (e) => console.warn("zip warning", e.message));
  archive.on("error", (e) => console.error("zip error", e));
  void archive.finalize();
  const fileName = `${safeName(full.req.code)}_${safeName(full.subject.code)}_${opts.latestOnly ? "latest" : "all-versions"}.zip`;
  return new Response(Readable.toWeb(archive) as unknown as ReadableStream, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "X-Zip-Entries": String(count),
    },
  });
}

export const trackerCsvName = (full: RequestFull) => `${safeName(full.req.code)}_${safeName(full.subject.code)}_tracker.csv`;
