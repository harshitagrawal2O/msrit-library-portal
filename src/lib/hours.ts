/**
 * Turns the opening hours the librarian typed in the site settings ("Monday – Saturday" / "8:00 AM – 9:00 PM") into a
 * schedule by weekday, so the home page can say "Open now" or "Closed". Pure functions, safe in client and server code.
 * Days that are not listed count as closed.
 */
export type Schedule = Record<number, [number, number]>;

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const dayIndex = (word: string) => DAYS.indexOf(word.trim().toLowerCase().slice(0, 3));

function parseDays(text: string): number[] | null {
  const out = new Set<number>();
  for (const part of text.split(/,|&|\band\b/i)) {
    const range = part.split(/\s*(?:–|-|\bto\b|\bthrough\b)\s*/i).filter(Boolean);
    if (range.length === 1) {
      const d = dayIndex(range[0]);
      if (d < 0) return null;
      out.add(d);
    } else if (range.length === 2) {
      const a = dayIndex(range[0]);
      const b = dayIndex(range[1]);
      if (a < 0 || b < 0) return null;
      for (let d = a; ; d = (d + 1) % 7) {
        out.add(d);
        if (d === b) break;
      }
    } else return null;
  }
  return out.size ? [...out] : null;
}

function parseClock(text: string): number | null {
  const m = text.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?$/i);
  if (!m) return null;
  const h = Number(m[1]) % 12;
  const min = Number(m[2] ?? 0);
  if (h > 11 || min > 59) return null;
  return (h + (m[3].toLowerCase() === "p" ? 12 : 0)) * 60 + min;
}

function parseTimes(text: string): [number, number] | null {
  const parts = text.split(/\s*(?:–|-|\bto\b)\s*/i);
  if (parts.length !== 2) return null;
  const open = parseClock(parts[0]);
  const close = parseClock(parts[1]);
  return open !== null && close !== null && close > open ? [open, close] : null;
}

/** The schedule, or null when none of the rows could be read (the caller then uses its own default). */
export function scheduleFromHours(rows: { days: string; time: string }[]): Schedule | null {
  const out: Schedule = {};
  let readable = 0;
  for (const r of rows) {
    const days = parseDays(r.days);
    const times = parseTimes(r.time);
    if (!days || !times) continue;
    readable++;
    for (const d of days) out[d] = times;
  }
  return readable ? out : null;
}
