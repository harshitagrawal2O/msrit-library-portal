import "server-only";
import { normalizeUsn, usnValidator } from "@/lib/usn";

export type UsnParse = {
  valid: string[];
  /** Entries that do not match the USN pattern, as typed (normalised). Must be fixed by the teacher. */
  invalid: string[];
  /** USNs that appeared more than once. They are merged into one, and reported. */
  duplicates: string[];
  /** Header line that was skipped from a CSV, if any. */
  skippedHeader?: string;
};

/**
 * Parse a pasted list (comma, space or new line separated) or the text of a CSV into unique, validated USNs (CLS-2).
 * Nothing is dropped silently: invalid entries and duplicates come back so the teacher can see them.
 * CSV mode: a line such as "1MS23CI040,Ravi Kumar" yields the USN and ignores the name cells; a first line that only
 * has column titles ("USN,Name") is skipped and reported.
 */
export async function parseUsns(text: string, mode: "paste" | "csv" = "paste"): Promise<UsnParse> {
  const ok = await usnValidator();
  const seen = new Set<string>();
  const dupes = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];
  let skippedHeader: string | undefined;

  const take = (usn: string) => {
    if (seen.has(usn)) {
      dupes.add(usn);
      return;
    }
    seen.add(usn);
    valid.push(usn);
  };
  const bad = (raw: string) => {
    const u = normalizeUsn(raw);
    if (u && !invalid.includes(u)) invalid.push(u);
  };

  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  let first = true;
  for (const line of lines) {
    if (!line.trim()) continue;
    if (mode === "csv") {
      const cells = line.split(/[,;\t]/).map((c) => normalizeUsn(c.replace(/^"|"$/g, "")));
      const hits = cells.filter((c) => c && ok(c));
      if (hits.length) hits.forEach(take);
      else if (first && cells.some((c) => /^USN/.test(c) || c === "ROLLNO" || c === "REGNO")) skippedHeader = line.trim().slice(0, 80);
      else bad(cells.find(Boolean) ?? "");
      first = false;
      continue;
    }
    first = false;
    for (const part of line.split(/[\s,;]+/)) {
      const usn = normalizeUsn(part);
      if (!usn) continue;
      if (ok(usn)) take(usn);
      else bad(usn);
    }
  }
  return { valid, invalid, duplicates: [...dupes], skippedHeader };
}

/** Merge several parses (paste + CSV + copied list) into one USN set, keeping the problems. */
export function mergeParses(parts: UsnParse[], extra: string[] = []): UsnParse {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  const valid: string[] = [];
  for (const u of [...extra, ...parts.flatMap((p) => p.valid)]) {
    if (seen.has(u)) dupes.add(u);
    else {
      seen.add(u);
      valid.push(u);
    }
  }
  for (const p of parts) p.duplicates.forEach((d) => dupes.add(d));
  return {
    valid,
    invalid: [...new Set(parts.flatMap((p) => p.invalid))],
    duplicates: [...dupes],
    skippedHeader: parts.find((p) => p.skippedHeader)?.skippedHeader,
  };
}
