import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { visibleSections } from "@/lib/cms/data";
import { safeHref } from "@/lib/cms/links";

/**
 * A plain-text index of the PUBLISHED public pages (from the published snapshot, never drafts), built from the CMS sections.
 * Kept in memory for a minute. Only page content is read: no submissions, users or admin data are touched here.
 */
export type PageDoc = { path: string; title: string; text: string; lines: string[]; links: { label: string; href: string }[] };

const TEXT_KEYS = new Set(["heading", "title", "text", "body", "intro", "caption", "description", "label", "note", "days", "time", "email", "phone", "name", "role", "buttonLabel", "searchLabel"]);
const LIST_KEYS = new Set(["address", "columns"]);

const stripInline = (s: string) =>
  s
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/^#{1,3}\s+/gm, "")
    .replace(/^\s*(?:[-*]|\d+\.)\s+/gm, "");

function walk(node: unknown, lines: string[], links: { label: string; href: string }[], depth = 0): void {
  if (depth > 6 || node === null || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const n of node) {
      if (typeof n === "string") lines.push(...stripInline(n).split("\n"));
      else walk(n, lines, links, depth + 1);
    }
    return;
  }
  const o = node as Record<string, unknown>;
  const label = [o.label, o.title, o.buttonLabel].find((v) => typeof v === "string" && v.trim()) as string | undefined;
  for (const hk of ["href", "buttonHref"]) {
    const h = typeof o[hk] === "string" ? safeHref(o[hk] as string) : null;
    if (h && label && !h.startsWith("mailto:") && !h.startsWith("tel:")) links.push({ label: label.trim().slice(0, 120), href: h });
  }
  for (const [k, v] of Object.entries(o)) {
    if (typeof v === "string") {
      if (!TEXT_KEYS.has(k)) continue;
      for (const m of v.matchAll(/\[([^\]]{1,200})\]\(([^)\s]+)\)/g)) {
        const h = safeHref(m[2]);
        if (h) links.push({ label: m[1], href: h });
      }
      lines.push(...stripInline(v).split("\n"));
    } else if (Array.isArray(v)) {
      if (LIST_KEYS.has(k)) walk(v, lines, links, depth + 1);
      else if (k === "rows") for (const r of v) walk(Array.isArray(r) ? r : [r], lines, links, depth + 1);
      else walk(v, lines, links, depth + 1);
    } else if (v && typeof v === "object") walk(v, lines, links, depth + 1);
  }
}

let cache: { at: number; docs: PageDoc[] } | null = null;

export async function loadPages(): Promise<PageDoc[]> {
  if (cache && Date.now() - cache.at < 60_000) return cache.docs;
  const db = await getDb();
  const rows = await db
    .select({ slug: schema.pages.slug, title: schema.pages.title, snapshot: schema.pageVersions.snapshot, deptCode: schema.departments.code, deptStatus: schema.departments.status, deptDeleted: schema.departments.deletedAt })
    .from(schema.pages)
    .innerJoin(schema.pageVersions, eq(schema.pageVersions.id, schema.pages.publishedVersionId))
    .leftJoin(schema.departments, eq(schema.departments.id, schema.pages.departmentId))
    .where(and(isNull(schema.pages.deletedAt), eq(schema.pages.visibility, "public"), eq(schema.pages.status, "published")));
  const docs: PageDoc[] = [];
  for (const r of rows) {
    if (r.deptCode && (r.deptStatus !== "active" || r.deptDeleted)) continue;
    const base = r.deptCode ? `/departments/${r.deptCode.toLowerCase()}` : "";
    if (!r.deptCode && r.slug === "home") continue; // the home page is not a CMS page
    const path = r.deptCode ? (r.slug === "home" ? base : `${base}/${r.slug}`) : `/${r.slug}`;
    const { title, sections } = visibleSections(r.snapshot);
    const lines: string[] = [];
    const links: { label: string; href: string }[] = [];
    for (const s of sections) walk(s.data, lines, links);
    const clean = lines.map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
    const seen = new Set<string>();
    docs.push({
      path,
      title: title || r.title,
      lines: clean,
      text: clean.join("\n"),
      links: links.filter((l) => (seen.has(l.href) ? false : (seen.add(l.href), true))).slice(0, 60),
    });
  }
  cache = { at: Date.now(), docs };
  return docs;
}

export const normalisePath = (input: string) => {
  let p = input.trim();
  try {
    if (/^https?:\/\//i.test(p)) p = new URL(p).pathname;
  } catch {
    /* keep as is */
  }
  p = p.split(/[?#]/)[0].replace(/\/+$/, "");
  return p === "" ? "/" : p.startsWith("/") ? p : `/${p}`;
};

export async function findPage(path: string): Promise<PageDoc | null> {
  const p = normalisePath(path).toLowerCase();
  return (await loadPages()).find((d) => d.path.toLowerCase() === p) ?? null;
}
