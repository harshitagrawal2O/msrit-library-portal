import "server-only";
import { cache } from "react";
import { and, asc, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { SETTING_DEFAULTS, type SettingsShape } from "@/lib/settings";
import { resolveHome, type HomeConfig } from "./home-config";
import { mediaIdsOf, parseSection, snapshotSchema, type ParsedSection, type Snapshot } from "./sections";
import type { MediaInfo, NewsView, RenderCtx } from "./render-ctx";

export type PublishedPage = {
  id: string;
  title: string;
  slug: string;
  departmentId: string | null;
  department: { id: string; code: string; name: string } | null;
  sections: ParsedSection[];
  versionId: string;
  publishedAt: Date;
};

/** Every setting the public shell and the site settings form use, with defaults filled in. */
const SITE_KEYS = [
  "site.name", "site.institute", "site.tagline", "site.logoMediaId", "site.contact", "site.hours", "site.opacSearchUrl",
  "site.remoteAccessUrl", "site.menuLinks", "site.nav", "site.topLinks", "site.footer", "site.social",
] as const;
export type SiteSettings = Pick<SettingsShape, (typeof SITE_KEYS)[number]>;

export const getSiteSettings = cache(async (): Promise<SiteSettings> => {
  const db = await getDb();
  const rows = await db.select().from(schema.settings).where(inArray(schema.settings.key, [...SITE_KEYS]));
  const out = { ...SETTING_DEFAULTS() } as Record<string, unknown>;
  for (const r of rows) out[r.key] = r.value;
  const result: Record<string, unknown> = {};
  for (const k of SITE_KEYS) result[k] = out[k];
  return result as SiteSettings;
});

/** The editable home page content (`site.home`), validated; the defaults when nothing is saved or the saved value is invalid. */
export const getHomeConfig = cache(async (): Promise<HomeConfig> => {
  const db = await getDb();
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, "site.home")).limit(1);
  return resolveHome(row?.value);
});

/** Sections of a snapshot that are visible and valid. A section that fails its schema is dropped, never rendered. */
export function visibleSections(snapshot: unknown): { title: string; sections: ParsedSection[] } {
  const snap = snapshotSchema.safeParse(snapshot);
  if (!snap.success) return { title: "", sections: [] };
  const sections: ParsedSection[] = [];
  for (const s of snap.data.sections) {
    if (s.hidden) continue;
    const r = parseSection(s);
    if (r.ok) sections.push(r.section);
    else console.warn("CMS: dropped invalid section", s.id, r.error);
  }
  return { title: snap.data.title, sections };
}

const isLive = () =>
  and(
    isNull(schema.pages.deletedAt),
    eq(schema.pages.visibility, "public"),
    eq(schema.pages.status, "published"),
  );

/**
 * The live version of a page: the published snapshot, never the draft sections.
 * Site page: getPublishedPage("about"). Department page: getPublishedPage("syllabus", "CSE") (code is case-insensitive).
 * Returns null for unpublished, hidden, soft-deleted pages and for pages of archived departments.
 */
export const getPublishedPage = cache(async (slug: string, deptCode?: string | null): Promise<PublishedPage | null> => {
  const db = await getDb();
  const [row] = await db
    .select({ page: schema.pages, version: schema.pageVersions, dept: schema.departments })
    .from(schema.pages)
    .innerJoin(schema.pageVersions, eq(schema.pageVersions.id, schema.pages.publishedVersionId))
    .leftJoin(schema.departments, eq(schema.departments.id, schema.pages.departmentId))
    .where(
      and(
        eq(schema.pages.slug, slug),
        isLive(),
        deptCode
          ? and(sql`upper(${schema.departments.code}) = ${deptCode.toUpperCase()}`, isNull(schema.departments.deletedAt), eq(schema.departments.status, "active"))
          : isNull(schema.pages.departmentId),
      ),
    )
    .limit(1);
  if (!row) return null;
  const { title, sections } = visibleSections(row.version.snapshot);
  return {
    id: row.page.id,
    title: title || row.page.title,
    slug: row.page.slug,
    departmentId: row.page.departmentId,
    department: row.dept ? { id: row.dept.id, code: row.dept.code, name: row.dept.name } : null,
    sections,
    versionId: row.version.id,
    publishedAt: row.version.publishedAt,
  };
});

export type DepartmentMenuItem = { id: string; code: string; name: string; href: string };

/** Departments that have at least one published page, for the Departments menu (WEB-4). */
export async function departmentMenu(): Promise<DepartmentMenuItem[]> {
  const db = await getDb();
  const rows = await db
    .selectDistinct({ id: schema.departments.id, code: schema.departments.code, name: schema.departments.name })
    .from(schema.departments)
    .innerJoin(schema.pages, eq(schema.pages.departmentId, schema.departments.id))
    .where(and(isLive(), isNull(schema.departments.deletedAt), eq(schema.departments.status, "active")))
    .orderBy(asc(schema.departments.name));
  return rows.map((r) => ({ ...r, href: `/departments/${r.code.toLowerCase()}` }));
}

export type MenuPage = { id: string; slug: string; title: string; href: string };

/** Published site pages that appear in the menu bar, in menu order (the home page is the fixed first item). */
export async function siteMenu(): Promise<MenuPage[]> {
  const db = await getDb();
  const rows = await db
    .select({ id: schema.pages.id, slug: schema.pages.slug, title: schema.pages.title, snapshot: schema.pageVersions.snapshot })
    .from(schema.pages)
    .innerJoin(schema.pageVersions, eq(schema.pageVersions.id, schema.pages.publishedVersionId))
    .where(and(isLive(), isNull(schema.pages.departmentId), eq(schema.pages.showInMenu, true)))
    .orderBy(asc(schema.pages.menuOrder), asc(schema.pages.title));
  return rows
    .filter((r) => r.slug !== "home")
    .map((r) => {
      const snap = snapshotSchema.safeParse(r.snapshot);
      return { id: r.id, slug: r.slug, title: (snap.success && snap.data.title) || r.title, href: `/${r.slug}` };
    });
}

export type DepartmentDirectoryEntry = { id: string; code: string; name: string; href: string; hasHome: boolean; pages: MenuPage[] };

/** Departments with their published pages (the home page of a department is the page with slug "home"). */
export async function departmentDirectory(onlyCode?: string): Promise<DepartmentDirectoryEntry[]> {
  const db = await getDb();
  const rows = await db
    .select({
      deptId: schema.departments.id,
      code: schema.departments.code,
      name: schema.departments.name,
      pageId: schema.pages.id,
      slug: schema.pages.slug,
      title: schema.pages.title,
      showInMenu: schema.pages.showInMenu,
      snapshot: schema.pageVersions.snapshot,
    })
    .from(schema.pages)
    .innerJoin(schema.pageVersions, eq(schema.pageVersions.id, schema.pages.publishedVersionId))
    .innerJoin(schema.departments, eq(schema.departments.id, schema.pages.departmentId))
    .where(
      and(
        isLive(),
        isNull(schema.departments.deletedAt),
        eq(schema.departments.status, "active"),
        onlyCode ? sql`upper(${schema.departments.code}) = ${onlyCode.toUpperCase()}` : undefined,
      ),
    )
    .orderBy(asc(schema.departments.name), asc(schema.pages.menuOrder), asc(schema.pages.title));
  const byDept = new Map<string, DepartmentDirectoryEntry>();
  for (const r of rows) {
    let e = byDept.get(r.deptId);
    const base = `/departments/${r.code.toLowerCase()}`;
    if (!e) byDept.set(r.deptId, (e = { id: r.deptId, code: r.code, name: r.name, href: base, hasHome: false, pages: [] }));
    if (r.slug === "home") {
      e.hasHome = true;
      continue;
    }
    if (!r.showInMenu) continue;
    const snap = snapshotSchema.safeParse(r.snapshot);
    e.pages.push({ id: r.pageId, slug: r.slug, title: (snap.success && snap.data.title) || r.title, href: `${base}/${r.slug}` });
  }
  return [...byDept.values()];
}

/** News and events that have not expired, newest first (CMS-8). */
export async function activeNews(limit = 20): Promise<NewsView[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.newsItems)
    .where(and(isNull(schema.newsItems.deletedAt), or(isNull(schema.newsItems.expiresAt), gt(schema.newsItems.expiresAt, new Date()))))
    .orderBy(desc(schema.newsItems.eventDate))
    .limit(limit);
  return rows.map((r) => ({ id: r.id, title: r.title, body: r.body ?? "", href: r.href ?? "", eventDate: r.eventDate.toISOString() }));
}

export async function mediaInfoFor(ids: string[]): Promise<Record<string, MediaInfo>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return {};
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.mediaFiles)
    .where(and(inArray(schema.mediaFiles.id, unique), isNull(schema.mediaFiles.deletedAt)));
  const out: Record<string, MediaInfo> = {};
  for (const r of rows) out[r.id] = { id: r.id, name: r.originalName, mime: r.mimeType, width: r.width, height: r.height, alt: r.alt ?? "", size: r.sizeBytes };
  return out;
}

/** Everything the section renderers need for these sections: image details, news and the site contact data. */
export async function buildRenderCtx(sections: { type: string; data: unknown }[], opts: { forceNews?: boolean } = {}): Promise<RenderCtx> {
  const ids = sections.flatMap((s) => mediaIdsOf(s.type, s.data));
  const wantsNews = !!opts.forceNews || sections.some((s) => s.type === "notices" && (s.data as { source?: string })?.source !== "manual");
  const [media, news, site] = await Promise.all([mediaInfoFor(ids), wantsNews ? activeNews(20) : Promise.resolve([]), getSiteSettings()]);
  return {
    media,
    news,
    site: { email: site["site.contact"].email, phone: site["site.contact"].phone, address: site["site.contact"].address, hours: site["site.hours"], opacSearchUrl: site["site.opacSearchUrl"] },
  };
}

export type { Snapshot };
