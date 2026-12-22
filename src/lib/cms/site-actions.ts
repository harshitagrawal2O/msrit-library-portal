"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { ensure, requireActor } from "@/lib/auth/guards";
import { can } from "@/lib/permissions";
import { requestMeta } from "@/lib/request-meta";
import { getSetting, setSetting, type SettingsShape } from "@/lib/settings";
import { isSafeHref, LINK_PROBLEM } from "./links";

const short = (n: number) => z.string().trim().max(n);
const link = z.string().trim().max(2000).refine((v) => isSafeHref(v), { message: LINK_PROBLEM });
const webUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => /^https?:\/\//i.test(v) && isSafeHref(v), { message: "Use a web address that starts with http:// or https://." });
const labelled = z.object({ label: short(80).min(1, "Every link needs a name."), href: link });

const siteSchema = z.object({
  name: short(120).min(1, "The site needs a name."),
  institute: short(160).min(1, "Enter the institute name."),
  tagline: short(160),
  logoMediaId: z.guid().nullable(),
  email: short(200).refine((v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "That email address does not look right."),
  phone: short(60),
  address: z.array(short(200)).max(8),
  hours: z.array(z.object({ days: short(80).min(1, "Every opening hours row needs the days."), time: short(80).min(1, "Every opening hours row needs the time.") })).max(10),
  opacSearchUrl: webUrl,
  remoteAccessUrl: webUrl.or(z.literal("")),
  menuLinks: z.array(labelled).max(12),
  topLinks: z.array(labelled).max(6),
  footerText: short(300),
  footerLinks: z.array(labelled).max(16),
  social: z.array(labelled).max(8),
});
export type SiteSettingsInput = z.input<typeof siteSchema>;
export type SiteSettingsResult = { ok: true } | { ok: false; error: string };

/** Librarian only (CMS-6). Re-checks the actor, validates every field, stores through settings.ts and audits the keys that changed. */
export async function saveSiteSettingsAction(input: SiteSettingsInput): Promise<SiteSettingsResult> {
  const actor = await requireActor();
  ensure(can.editSite(actor));
  const p = siteSchema.safeParse(input);
  if (!p.success) {
    const i = p.error.issues[0];
    return { ok: false, error: `${i.message}${i.path.length ? ` (${i.path.filter((x) => typeof x === "string").join(" > ")})` : ""}` };
  }
  const d = p.data;
  const db = await getDb();
  if (d.logoMediaId) {
    const [m] = await db
      .select()
      .from(schema.mediaFiles)
      .where(and(eq(schema.mediaFiles.id, d.logoMediaId), eq(schema.mediaFiles.kind, "site"), isNull(schema.mediaFiles.deletedAt)));
    if (!m || !m.mimeType.startsWith("image/")) return { ok: false, error: "The logo must be a picture from the media library." };
  }
  const next: Partial<SettingsShape> = {
    "site.name": d.name,
    "site.institute": d.institute,
    "site.tagline": d.tagline,
    "site.logoMediaId": d.logoMediaId,
    "site.contact": { email: d.email, phone: d.phone, address: d.address.filter(Boolean) },
    "site.hours": d.hours,
    "site.opacSearchUrl": d.opacSearchUrl,
    "site.remoteAccessUrl": d.remoteAccessUrl,
    "site.menuLinks": d.menuLinks,
    "site.topLinks": d.topLinks,
    "site.footer": { text: d.footerText, links: d.footerLinks },
    "site.social": d.social,
  };
  const changed: string[] = [];
  for (const [k, v] of Object.entries(next) as [keyof SettingsShape, never][]) {
    const before = await getSetting(k);
    if (JSON.stringify(before) !== JSON.stringify(v)) {
      await setSetting(k, v, actor.id);
      changed.push(k);
    }
  }
  if (changed.length) await audit({ actor, action: "settings.update", targetType: "settings", details: { keys: changed }, ip: (await requestMeta()).ip });
  revalidatePath("/", "layout");
  revalidatePath("/dashboard/site");
  return { ok: true };
}

// ── news and events (CMS-8) ──────────────────────────────────────

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.");
const newsSchema = z.object({
  title: short(200).min(1, "Give the item a title."),
  body: short(1000),
  href: z.string().trim().max(2000).refine((v) => v === "" || isSafeHref(v), { message: LINK_PROBLEM }),
  eventDate: dateStr,
  expires: z.string().trim().refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Choose a valid end date, or leave it empty."),
});

function back(notice: string, tone?: "error"): never {
  redirect(`/dashboard/site/news?notice=${encodeURIComponent(notice)}${tone ? "&tone=error" : ""}`);
}

function parseNews(form: FormData) {
  const p = newsSchema.safeParse({
    title: form.get("title"),
    body: form.get("body") ?? "",
    href: form.get("href") ?? "",
    eventDate: form.get("eventDate"),
    expires: form.get("expires") ?? "",
  });
  if (!p.success) back(p.error.issues[0].message, "error");
  const v = p.data!;
  const eventDate = new Date(`${v.eventDate}T09:00:00+05:30`);
  const expiresAt = v.expires ? new Date(`${v.expires}T23:59:59+05:30`) : null; // an item stays up through its last day, India time
  if (Number.isNaN(eventDate.getTime()) || (expiresAt && Number.isNaN(expiresAt.getTime()))) back("That date is not valid.", "error");
  if (expiresAt && expiresAt < eventDate) back("The end date cannot be before the event date.", "error");
  return { title: v.title, body: v.body || null, href: v.href || null, eventDate, expiresAt };
}

export async function createNewsAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  ensure(can.editSite(actor));
  const v = parseNews(form);
  const db = await getDb();
  const [row] = await db.insert(schema.newsItems).values({ ...v, createdBy: actor.id }).returning();
  await audit({ actor, action: "news.create", targetType: "news", targetId: row.id, details: { title: v.title }, ip: (await requestMeta()).ip });
  revalidatePath("/", "layout");
  back(`Added "${v.title}". It shows on the home page now.`);
}

async function newsRow(id: unknown) {
  const actor = await requireActor();
  ensure(can.editSite(actor));
  if (!z.guid().safeParse(id).success) notFound();
  const db = await getDb();
  const [row] = await db.select().from(schema.newsItems).where(and(eq(schema.newsItems.id, id as string), isNull(schema.newsItems.deletedAt)));
  if (!row) notFound();
  return { actor, row, db };
}

export async function updateNewsAction(form: FormData): Promise<void> {
  const { actor, row, db } = await newsRow(form.get("id"));
  const v = parseNews(form);
  await db.update(schema.newsItems).set({ ...v, updatedAt: new Date() }).where(eq(schema.newsItems.id, row.id));
  await audit({ actor, action: "news.update", targetType: "news", targetId: row.id, details: { title: v.title }, ip: (await requestMeta()).ip });
  revalidatePath("/", "layout");
  back(`Saved "${v.title}".`);
}

export async function deleteNewsAction(form: FormData): Promise<void> {
  const { actor, row, db } = await newsRow(form.get("id"));
  await db.update(schema.newsItems).set({ deletedAt: new Date() }).where(eq(schema.newsItems.id, row.id));
  await audit({ actor, action: "news.delete", targetType: "news", targetId: row.id, details: { title: row.title }, ip: (await requestMeta()).ip });
  revalidatePath("/", "layout");
  back(`Removed "${row.title}".`);
}
