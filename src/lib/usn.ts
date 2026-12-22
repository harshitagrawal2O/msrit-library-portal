import "server-only";
import { getSetting } from "@/lib/settings";

export const normalizeUsn = (raw: string) => raw.trim().toUpperCase().replace(/\s+/g, "");

export async function usnValidator(): Promise<(usn: string) => boolean> {
  const pattern = await getSetting("usn.pattern");
  const re = new RegExp(pattern);
  return (usn) => re.test(usn);
}

/** Parse a pasted list or CSV text into unique, normalised USNs, split into valid and invalid (CLS-2). */
export async function parseUsnList(text: string): Promise<{ valid: string[]; invalid: string[]; duplicates: number }> {
  const ok = await usnValidator();
  const seen = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];
  let duplicates = 0;
  for (const part of text.split(/[\s,;]+/)) {
    const usn = normalizeUsn(part);
    if (!usn) continue;
    if (seen.has(usn)) {
      duplicates++;
      continue;
    }
    seen.add(usn);
    (ok(usn) ? valid : invalid).push(usn);
  }
  return { valid, invalid, duplicates };
}
