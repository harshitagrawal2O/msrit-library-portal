import "server-only";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { DEFAULT_HOME, type HomeConfig } from "@/lib/cms/home-config";

/** Today's academic year label in India (starts in June): "2026-27". */
export function academicYearOf(d = new Date()): string {
  const y = d.getFullYear();
  const start = d.getMonth() >= 5 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

type Hours = { days: string; time: string }[];

/** One entry of the public mega-menu. With `groups` it opens a dropdown panel (one column per group); with only `href` it is a plain link. */
export type NavItem = {
  label: string;
  href?: string;
  groups?: { heading?: string; links: { label: string; href: string; note?: string }[] }[];
};

export type SettingsShape = {
  "site.name": string;
  "site.institute": string;
  "site.tagline": string;
  "site.logoMediaId": string | null;
  "site.contact": { email: string; address: string[]; phone: string };
  "site.hours": Hours;
  "site.opacSearchUrl": string;
  "site.remoteAccessUrl": string;
  /** Extra links in the public menu bar, after the page menu (workstream A). */
  "site.menuLinks": { label: string; href: string }[];
  /** The public mega-menu. Empty means the page menu plus `site.menuLinks` is shown instead. */
  "site.nav": NavItem[];
  /** Links at the right of the orange strip above the logo band. */
  "site.topLinks": { label: string; href: string }[];
  "site.footer": { text: string; links: { label: string; href: string }[] };
  "site.social": { label: string; href: string }[];
  /** Editable parts of the home page. Read it through `getHomeConfig` (validated, with defaults). */
  "site.home": HomeConfig;
  /** USN rule; a scheme change needs no code change. */
  "usn.pattern": string;
  "academic.currentYear": string;
  /** Campus network ranges (CIDR) for "Campus only" files. Empty means only logged-in users count as campus. */
  "campus.cidrs": string[];
  /** Years to keep submissions that were not added to a course pack. The PRD leaves [N] open; default 2. */
  "retention.submissionYears": number;
  /** HOD-6: department page edits wait for the librarian's approval. */
  "approval.hodPages": boolean;
  "upload.maxMb": number;
  "upload.maxFiles": number;
  "upload.allowedTypes": string[];
  /** Student upload rate limits (PRD security): uploads per USN per request per hour, and uploads per IP per hour. */
  "upload.perUsnPerHour": number;
  "upload.perIpPerHour": number;
  /** Sathne (AI assistant). The Groq key is stored encrypted (AES-256-GCM); never read these through a public settings form. */
  "sathne.groq_key_enc": string | null;
  "sathne.groq_key_set_at": string | null;
  "sathne.groq_key_last4": string | null;
  "sathne.rotation_days": number;
  /** When the last rotation reminder email was sent (ISO), so one reminder goes out per due period. */
  "sathne.rotation_reminded_at": string | null;
};
export type SettingKey = keyof SettingsShape;

export const SETTING_DEFAULTS = (): SettingsShape => ({
  "site.name": "MSRIT Library",
  "site.institute": "Ramaiah Institute of Technology",
  "site.tagline": "A Gateway of Knowledge",
  "site.logoMediaId": null,
  "site.contact": {
    email: "chieflibrarian@msrit.edu",
    address: ["Chief Librarian", "M. S. Ramaiah Institute of Technology", "MSR Nagar, Bengaluru – 560054"],
    phone: "",
  },
  "site.hours": [
    { days: "Monday – Saturday", time: "8:00 AM – 9:00 PM" },
    { days: "Sunday", time: "9:00 AM – 4:30 PM" },
  ],
  "site.opacSearchUrl": "http://103.16.200.73/cgi-bin/koha/opac-search.pl",
  "site.remoteAccessUrl": "https://access.vtuconsortium.com/msrit",
  "site.menuLinks": [],
  "site.nav": [],
  "site.topLinks": [],
  "site.footer": { text: "", links: [] },
  "site.social": [],
  "site.home": DEFAULT_HOME(),
  "usn.pattern": "^1MS\\d{2}[A-Z]{2}\\d{3}$",
  "academic.currentYear": academicYearOf(),
  "campus.cidrs": [],
  "retention.submissionYears": 2,
  "approval.hodPages": false,
  "upload.maxMb": 50,
  "upload.maxFiles": 5,
  "upload.allowedTypes": ["pdf", "docx", "pptx", "xlsx", "jpg", "png", "zip", "mp4"],
  "upload.perUsnPerHour": 10,
  "upload.perIpPerHour": 60,
  "sathne.groq_key_enc": null,
  "sathne.groq_key_set_at": null,
  "sathne.groq_key_last4": null,
  "sathne.rotation_days": 7,
  "sathne.rotation_reminded_at": null,
});

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingsShape[K]> {
  const db = await getDb();
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, key)).limit(1);
  return (row ? row.value : SETTING_DEFAULTS()[key]) as SettingsShape[K];
}

export async function setSetting<K extends SettingKey>(key: K, value: SettingsShape[K], userId?: string): Promise<void> {
  const db = await getDb();
  await db
    .insert(schema.settings)
    .values({ key, value: value as never, updatedBy: userId })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: value as never, updatedAt: new Date(), updatedBy: userId } });
}

export const currentAcademicYear = () => getSetting("academic.currentYear");
