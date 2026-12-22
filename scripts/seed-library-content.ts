/**
 * Imports the whole content of the old library website (msritlibrary.org, as rebuilt in D:/New folder/msrit-library) into the
 * portal CMS: 63 generic pages plus the hand-built pages (about, team, messages, vision, facilities, contact, ask a librarian,
 * recent publications, resource finder) as published pages made of sections, the images they use, and the `site.nav` menu.
 *
 * Source data: scripts/content/library-content.json and scripts/content/media/ (made by scripts/content/export-source.ts), plus what
 * the live site has newer than that export (scripts/content/live-additions.json, live-media.json) and the documents the old site
 * linked (scripts/content/documents-manifest.json and files/, made by scripts/content/fetch-documents.ts). Documents are uploaded
 * as site media and the links on the pages point at the local copies (/files/site/<id>); a document that could not be downloaded
 * keeps its old address.
 * Idempotent and safe for librarians:
 *  - a page is created when its slug is free;
 *  - a page this script created is updated only while nobody has changed it (its live version still carries the import note
 *    and the draft equals the live version); a page someone else made, or edited, is never touched;
 *  - images are matched by content (sha256), so re-runs and existing uploads are reused;
 *  - `site.nav` is written when it is empty or still exactly what this script wrote last time.
 *
 * Run alone:   npx tsx --conditions react-server scripts/seed-library-content.ts     (also run by scripts/seed.ts)
 */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { and, eq, inArray, isNull } from "drizzle-orm";
import sharp from "sharp";
import { getDb, schema } from "../src/db";
import { contentHash, hasUnpublishedChanges, readDraft, stableStringify } from "../src/lib/cms/pages";
import { isSafeHref } from "../src/lib/cms/links";
import { CARD_ICONS, sectionSchemas, snapshotSchema, SLUG_RE, toAnchor, type SectionType } from "../src/lib/cms/sections";
import { DOC_URL, docKey, type DocEntry } from "./content/fetch-documents";
import { dirs, storeBuffer } from "../src/lib/storage";

// ── source data types (what scripts/content/export-source.ts writes) ──────────────────────────────

type LinkItem = { title: string; href: string; description?: string; image?: string; tag?: string };
type Block =
  | { type: "prose"; heading?: string; paragraphs: string[] }
  | { type: "links"; heading?: string; intro?: string; items: LinkItem[]; variant?: "logo" | "card" | "list" | "pill" }
  | { type: "list"; heading?: string; intro?: string; items: string[]; ordered?: boolean }
  | { type: "gallery"; heading?: string; intro?: string; images: { image: string; alt: string; href?: string; caption?: string }[]; shape?: "cover" | "wide" | "auto" }
  | { type: "callout"; title: string; body?: string; href?: string; cta?: string; tone?: "info" | "note" | "rose" }
  | { type: "launch"; title: string; href: string; body?: string; cta?: string; image?: string }
  | { type: "table"; heading?: string; intro?: string; columns: string[]; rows: string[][] }
  | { type: "faq"; heading?: string; items: { q: string; a: string }[] }
  | { type: "entries"; heading?: string; intro?: string; items: { title: string; body: string[]; href?: string; meta?: string }[] };
type PageContent = { slug: string; title: string; section: string; summary: string; parent?: string; blocks: Block[] };
type Person = { name: string; role: string; qualifications?: string; photo?: string; org?: string };
type Message = { name: string; role: string; note?: string; photo: string; href?: string; message: string };
type Row = { days: string; time: string };
type Content = {
  pages: PageContent[];
  team: { leadership: Person[]; professional: Person[]; semiProfessional: Person[]; supporting: Person[]; messages: Message[] };
  site: {
    site: { email: string; address: string[]; buildingPhoto: string; founded: number };
    external: Record<string, string>;
    hours: { regular: { label: string; rows: Row[] }; exam: { label: string; rows: Row[] }; circulation: { label: string; rows: Row[] } };
    libraries: { name: string; location: string; disciplines: string; area: number; seats: number; systems: number; extra: string[] }[];
  };
  rules: string[];
  privileges: { students: string; faculty: string; fines: string };
  nav: { label: string; href?: string; columns?: { title: string; links: { label: string; href: string; description?: string }[] }[] }[];
  resources: { title: string; href: string; description: string; source: string; group: string; tag?: string }[];
  publications: { authors: string; year: number; title: string; journal: string; citation: string; doi: string }[];
  manifest: Record<string, [number, number, string]>;
};

type Additions = {
  pages?: PageContent[];
  urlReplacements?: Record<string, string>;
  textReplacements?: { slug: string; from: string; to: string }[];
  removeItems?: { slug: string; heading: string; title: string }[];
  appendItems?: { slug: string; heading: string; items: LinkItem[] }[];
  insertBlocks?: { slug: string; afterHeading: string; blocks: Block[] }[];
};

type NavLinkItem = { label: string; href: string; note?: string };
type NavItem = { label: string; href?: string; groups?: { heading?: string; links: NavLinkItem[] }[] };

type Spec = { type: SectionType; data: Record<string, unknown> };
type Card = { title: string; text?: string; href?: string; icon?: (typeof CARD_ICONS)[number] | null; mediaId?: string | null; alt?: string };

export const IMPORT_NOTE = "import:msritlibrary";
const SEED_SITE_NOTE = "First version, from the current library website";
/** Pages scripts/seed-site.ts used to make; the import supersedes them (see retireSeedSitePages). */
const SUPERSEDED_SEED_SLUGS = ["about", "library-team", "services", "rules-and-timings", "contact"];
/** Crawl pages that are consciously not imported. */
const SKIPPED_CRAWL_PAGES: Record<string, string> = {
  home: "the home page is a bespoke component, not a CMS page",
  "_site-chrome-home-full": "crawl of the shared header and footer, not a page",
  "aicte-prefered-oss": "duplicate of commercial-softwares-oss (redirected by next.config.ts of the rebuilt site)",
  blank: "empty placeholder page (redirected to coursepack)",
  "blank-1": "empty placeholder page (redirected to coursepack)",
};

// ── small text helpers ───────────────────────────────────────────────────────────────────────────

const fits = new Set<string>();
/** Cut to a field limit with an ellipsis, and remember that it happened. */
function fit(s: string, max: number, what: string): string {
  if (s.length <= max) return s;
  fits.add(what);
  return s.slice(0, max - 1).trimEnd() + "\u2026";
}

/** Text that goes into rich markup as it is: refuse anything the rich text parser would read as markup. */
function plain(s: string, where: string, opts: { startOfLine?: boolean } = {}): string {
  const t = s.replace(/\r\n?/g, "\n").trim();
  if (/\*\*|\]\(/.test(t)) throw new Error(`${where}: text contains rich text markup: ${t.slice(0, 80)}`);
  if (opts.startOfLine !== false && /(^|\n)\s*(#{2,3}\s|[-*]\s|\d{1,3}[.)]\s)/.test(t)) throw new Error(`${where}: text line starts like a list or heading: ${t.slice(0, 80)}`);
  return t;
}
const inlineText = (s: string, where: string) => plain(s, where, { startOfLine: false }).replace(/\s*\n\s*/g, " ");
const bold = (s: string, where: string) => `**${inlineText(s, where)}**`;
const mdLink = (label: string, href: string, where: string) =>
  `[${inlineText(label, where).replace(/[[\]]/g, "")}](${href.replace(/\(/g, "%28").replace(/\)/g, "%29").replace(/\s/g, "%20")})`;

/** Split long rich text on its blank lines into pieces under the 20,000 character limit. */
function chunkBody(parts: string[], limit = 18000): string[] {
  const out: string[] = [];
  let cur = "";
  for (const p of parts) {
    if (cur && cur.length + p.length + 2 > limit) {
      out.push(cur);
      cur = "";
    }
    cur = cur ? `${cur}\n\n${p}` : p;
  }
  if (cur) out.push(cur);
  return out;
}

function chunks<T>(a: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
  return out.length ? out : [[]];
}
const contd = (heading: string | undefined, i: number) => (i === 0 ? (heading ?? "") : heading ? `${heading} (continued)` : "");

/** Routes of the application itself that menu and page links may point at. */
const APP_ROUTES = new Set(["course-packs", "departments", "ask-a-librarian"]);
/** The old "coursepack" hub page moves aside: /coursepack now redirects to the course packs library (next.config.ts). */
const HUB = { from: "coursepack", to: "coursepacks-about" };

function mapStrings<T>(v: T, fn: (s: string) => string): T {
  if (typeof v === "string") return fn(v) as unknown as T;
  if (Array.isArray(v)) return v.map((x) => mapStrings(x, fn)) as unknown as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mapStrings(x, fn)])) as T;
  return v;
}

/** Puts what the live site has newer than the export on top of it (see scripts/content/live-additions.json). */
function applyAdditions(c: Content, add: Additions) {
  for (const p of add.pages ?? []) {
    const i = c.pages.findIndex((x) => x.slug === p.slug);
    if (i >= 0) c.pages[i] = p;
    else c.pages.push(p);
  }
  const reps = new Map(Object.entries(add.urlReplacements ?? {}).map(([k, v]) => [docKey(k), v]));
  if (reps.size) c.pages = mapStrings(c.pages, (x) => (DOC_URL.test(x) && reps.has(docKey(x)) ? reps.get(docKey(x))! : x));
  const page = (slug: string) => {
    const p = c.pages.find((x) => x.slug === slug);
    if (!p) throw new Error(`live-additions.json: no page ${slug}`);
    return p;
  };
  const block = (slug: string, heading: string) => {
    const b = page(slug).blocks.find((x) => "heading" in x && x.heading === heading);
    if (!b) throw new Error(`live-additions.json: page ${slug} has no block headed "${heading}"`);
    return b;
  };
  for (const t of add.textReplacements ?? []) {
    let hit = false;
    const p = page(t.slug);
    p.blocks = mapStrings(p.blocks, (x) => {
      if (!x.includes(t.from)) return x;
      hit = true;
      return x.split(t.from).join(t.to);
    });
    if (!hit) throw new Error(`live-additions.json: "${t.from}" not found on ${t.slug}`);
  }
  for (const r of add.removeItems ?? []) {
    const b = block(r.slug, r.heading);
    if (b.type !== "links") throw new Error(`live-additions.json: ${r.slug} "${r.heading}" is not a link block`);
    const n = b.items.length;
    b.items = b.items.filter((x) => x.title !== r.title);
    if (b.items.length === n) throw new Error(`live-additions.json: no item "${r.title}" in ${r.slug}`);
  }
  for (const a of add.appendItems ?? []) {
    const b = block(a.slug, a.heading);
    if (b.type !== "links") throw new Error(`live-additions.json: ${a.slug} "${a.heading}" is not a link block`);
    b.items.push(...a.items);
  }
  for (const ins of add.insertBlocks ?? []) {
    const p = page(ins.slug);
    const i = p.blocks.findIndex((x) => "heading" in x && x.heading === ins.afterHeading);
    if (i < 0) throw new Error(`live-additions.json: ${ins.slug} has no block headed "${ins.afterHeading}"`);
    p.blocks.splice(i + 1, 0, ...ins.blocks);
  }
  // the old coursepack hub makes way for the course packs library
  const toHub = (x: string) => (x === `/${HUB.from}` ? "/course-packs" : x);
  c.pages = mapStrings(c.pages, toHub);
  c.nav = mapStrings(c.nav, toHub);
  for (const p of c.pages) {
    if (p.slug === HUB.from) p.slug = HUB.to;
    if (p.parent === HUB.from) p.parent = HUB.to;
  }
}

const fmtBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const docType = (d: { file: string; mime: string }) => (d.file.split(".").pop() ?? "file").toUpperCase();

// ── main ─────────────────────────────────────────────────────────────────────────────────────────

export default async function main() {
  const root = path.join(process.cwd(), "scripts", "content");
  const c = JSON.parse(readFileSync(path.join(root, "library-content.json"), "utf8")) as Content;
  const mediaDir = path.join(root, "media");
  const db = await getDb();

  // what the live site has newer than the export
  const readJson = <T,>(f: string): T | null => (existsSync(path.join(root, f)) ? (JSON.parse(readFileSync(path.join(root, f), "utf8")) as T) : null);
  Object.assign(c.manifest, readJson<Record<string, [number, number, string]>>("live-media.json") ?? {});
  applyAdditions(c, readJson<Additions>("live-additions.json") ?? {});
  // new studio portraits (blue background): scripts/content/team-photos.json maps "Name | Role" to a photo id
  {
    const tp = readJson<{ photos: Record<string, { width: number; height: number }>; map: Record<string, string> }>("team-photos.json");
    if (tp) {
      for (const [id, m] of Object.entries(tp.photos)) c.manifest[id] = [m.width, m.height, "webp"];
      for (const p of [...c.team.leadership, ...c.team.professional, ...c.team.semiProfessional, ...c.team.supporting]) {
        const id = tp.map[`${p.name} | ${p.role}`];
        if (id && tp.photos[id]) p.photo = id;
        else if (id) throw new Error(`team-photos.json: unknown photo id ${id}`);
      }
    }
  }
  const docManifest = readJson<{ documents: DocEntry[] }>("documents-manifest.json")?.documents ?? [];
  const docsByKey = new Map(docManifest.map((d) => [d.key, d]));
  const filesDir = path.join(root, "files");

  const [librarian] = await db.select().from(schema.users).where(eq(schema.users.email, "librarian@demo.test"));
  const actorId = librarian?.id ?? null;

  // ── media ──
  const altById = new Map<string, string>();
  const noteAlt = (id: string | undefined, alt: string | undefined) => {
    if (id && alt && !altById.has(id)) altById.set(id, alt.trim().slice(0, 300));
  };
  const mediaIdBySource = new Map<string, string>();
  const mediaStats = { created: 0, reused: 0 };

  function sourceFile(id: string): { file: string; ext: string } {
    const ext = c.manifest[id]?.[2] ?? "webp";
    const file = path.join(mediaDir, `${id}.${ext}`);
    if (!existsSync(file)) throw new Error(`Image ${id} is used by the content but ${file} does not exist. Re-run scripts/content/export-source.ts.`);
    return { file, ext };
  }

  /** Portal media row (kind "site") for a source image id; created once, matched by content afterwards. */
  async function media(id: string): Promise<string> {
    const known = mediaIdBySource.get(id);
    if (known) return known;
    const { file, ext } = sourceFile(id);
    const buf = readFileSync(file);
    const sha = createHash("sha256").update(buf).digest("hex");
    const [have] = await db
      .select()
      .from(schema.mediaFiles)
      .where(and(eq(schema.mediaFiles.sha256, sha), eq(schema.mediaFiles.kind, "site"), isNull(schema.mediaFiles.deletedAt)));
    if (have) {
      mediaStats.reused++;
      mediaIdBySource.set(id, have.id);
      return have.id;
    }
    const meta = await sharp(buf).metadata();
    const stored = await storeBuffer(dirs.siteMedia(), `import-${id.slice(0, 6)}${id.slice(-10)}`, ext, buf);
    const [row] = await db
      .insert(schema.mediaFiles)
      .values({
        originalName: `${id}.${ext}`,
        storedPath: stored.storedPath,
        mimeType: ext === "gif" ? "image/gif" : "image/webp",
        sizeBytes: stored.sizeBytes,
        sha256: stored.sha256,
        uploadedBy: actorId,
        kind: "site",
        width: meta.width ?? c.manifest[id]?.[0] ?? null,
        height: (ext === "gif" ? meta.pageHeight : undefined) ?? meta.height ?? c.manifest[id]?.[1] ?? null,
        alt: altById.get(id) ?? null,
        createdBy: actorId,
      })
      .returning();
    mediaStats.created++;
    mediaIdBySource.set(id, row.id);
    return row.id;
  }

  // ── documents (PDF, XLSX, ZIP ...) from the old site ──
  type LocalDoc = { url: string; mediaId: string; label: string; title: string };
  const docByLocalUrl = new Map<string, LocalDoc>();
  const docUrlByKey = new Map<string, LocalDoc>();
  const docStats = { created: 0, reused: 0, dead: [] as string[], missingFile: [] as string[] };

  async function documentMedia(d: DocEntry): Promise<LocalDoc | null> {
    const done = docUrlByKey.get(d.key);
    if (done) return done;
    const abs = path.join(filesDir, d.file);
    if (d.status !== "ok" || !d.file || !existsSync(abs)) {
      (d.status === "ok" ? docStats.missingFile : docStats.dead).push(d.key);
      return null;
    }
    const buf = readFileSync(abs);
    const sha = createHash("sha256").update(buf).digest("hex");
    const ext = d.file.split(".").pop() ?? "bin";
    const [have] = await db
      .select()
      .from(schema.mediaFiles)
      .where(and(eq(schema.mediaFiles.sha256, sha), eq(schema.mediaFiles.kind, "site"), isNull(schema.mediaFiles.deletedAt)));
    let id = have?.id;
    if (have) docStats.reused++;
    else {
      const stored = await storeBuffer(dirs.siteMedia(), `doc-${d.file.replace(/\.[a-z0-9]+$/i, "").slice(0, 60)}`, ext, buf);
      const [row] = await db
        .insert(schema.mediaFiles)
        .values({
          originalName: d.file.replace(/-[0-9a-f]{6}(\.[a-z0-9]+)$/i, "$1"),
          storedPath: stored.storedPath,
          mimeType: d.mime,
          sizeBytes: stored.sizeBytes,
          sha256: stored.sha256,
          uploadedBy: actorId,
          kind: "site",
          alt: d.title.slice(0, 300),
          createdBy: actorId,
        })
        .returning();
      id = row.id;
      docStats.created++;
    }
    const doc: LocalDoc = { url: `/files/site/${id}`, mediaId: id!, label: `${docType(d)}, ${fmtBytes(d.size)}`, title: d.title };
    docUrlByKey.set(d.key, doc);
    docByLocalUrl.set(doc.url, doc);
    return doc;
  }
  /** A document of the old site by its title, uploaded on first use (null when it could not be downloaded). */
  const docByTitle = async (re: RegExp) => {
    const d = docManifest.find((x) => re.test(x.title));
    return d ? documentMedia(d) : null;
  };
  // every document the pages link to is uploaded now, so conversion below can swap addresses synchronously
  {
    const wanted = new Set<string>();
    mapStrings(c.pages, (x) => {
      if (DOC_URL.test(x)) wanted.add(docKey(x));
      return x;
    });
    for (const k of [...wanted].sort()) {
      const d = docsByKey.get(k);
      if (!d) docStats.dead.push(k);
      else await documentMedia(d);
    }
    c.pages = mapStrings(c.pages, (x) => (DOC_URL.test(x) ? (docUrlByKey.get(docKey(x))?.url ?? x) : x));
  }
  const docInfo = (href: string | undefined) => (href ? docByLocalUrl.get(href) : undefined);

  // ── tables and anchors ──
  const tableSpec = (t: { heading?: string; caption?: string; columns: string[]; rows: string[][]; rowHeaders?: boolean }): Spec => ({
    type: "table",
    data: {
      heading: fit((t.heading ?? "").trim(), 160, "table heading"),
      caption: fit((t.caption ?? "").replace(/\s+/g, " ").trim(), 300, "table caption"),
      columns: t.columns.map((x) => fit(x.trim(), 160, "table column")),
      rows: t.rows.map((r) => r.map((x) => fit((x ?? "").replace(/\s+/g, " ").trim(), 1000, "table cell"))),
      rowHeaders: t.rowHeaders ?? true,
    },
  });

  /** "Publisher: What can I access?" / "Publisher: User guide" link rows become one row per publisher, one column per kind of file. */
  function documentGrid(page: PageContent, b: Extract<Block, { type: "links" }>, items: LinkItem[]): Spec[] | null {
    if (!/title lists/i.test(b.heading ?? "")) return null;
    const parts = items.map((x) => {
      const i = x.title.lastIndexOf(": ");
      return i > 0 ? { who: x.title.slice(0, i), what: x.title.slice(i + 2), href: x.href } : null;
    });
    if (parts.some((x) => !x)) return null;
    const kinds = [...new Set(parts.map((x) => x!.what))];
    if (kinds.length > 3) return null;
    const who = [...new Set(parts.map((x) => x!.who))];
    const rows = who.map((name) => [
      name,
      ...kinds.map((k) => {
        const hit = parts.find((x) => x!.who === name && x!.what === k);
        if (!hit) return "";
        const doc = docInfo(hit.href);
        return `[${doc ? doc.label : "Open"}](${hit.href.replace(/\(/g, "%28").replace(/\)/g, "%29")})`;
      }),
    ]);
    return [tableSpec({ heading: b.heading, caption: b.intro, columns: ["Resource", ...kinds], rows })];
  }

  /** A section whose heading matches an in-page link (#name) on the same page gets that anchor. */
  function withAnchors(slug: string, specs: Spec[]) {
    const wanted = new Set<string>();
    for (const sp of specs) {
      const d = sp.data as { links?: { href?: string }[]; rows?: string[][] };
      for (const l of d.links ?? []) if (l.href?.startsWith("#")) wanted.add(l.href.slice(1));
      for (const r of d.rows ?? []) for (const cell of r) for (const m of cell.matchAll(/\]\(#([^)\s]+)\)/g)) wanted.add(m[1]);
    }
    if (!wanted.size) return;
    const given = new Set<string>();
    for (const sp of specs) {
      const d = sp.data as { heading?: string; title?: string; anchorId?: string };
      const a = toAnchor(d.heading || d.title || "");
      if (a && wanted.has(a) && !given.has(a) && !d.anchorId) {
        d.anchorId = a;
        given.add(a);
      }
    }
    for (const w of wanted) if (!given.has(w)) fits.add(`${slug}: in-page link #${w} has no section with a matching heading`);
  }

  // ── block conversion ──
  const slugs = new Set<string>();
  const where = (slug: string, i: number, t: string) => `${slug} block ${i + 1} (${t})`;

  function cardsFrom(list: Card[], opts: { heading?: string; intro?: string; columns: "2" | "3" | "4" }): Spec[] {
    return chunks(list, 24).map((part, i) => ({
      type: "cards" as const,
      data: { heading: contd(opts.heading, i), intro: i === 0 ? (opts.intro ?? "") : "", columns: opts.columns, cards: part.map((x) => ({ title: x.title, text: x.text ?? "", href: x.href ?? "", icon: x.icon ?? null, mediaId: x.mediaId ?? null, alt: x.alt ?? "" })) },
    }));
  }
  function linksFrom(list: { label: string; href: string; note?: string }[], opts: { heading?: string; columns: "1" | "2" | "3" }): Spec[] {
    return chunks(list, 60).map((part, i) => ({ type: "links" as const, data: { heading: contd(opts.heading, i), columns: opts.columns, links: part.map((x) => ({ label: x.label, href: x.href, note: x.note ?? "" })) } }));
  }
  const text = (body: string, heading = "", panel = false): Spec => ({ type: "text", data: { heading, body, panel } });
  const bodies = (heading: string, parts: string[], panel = false): Spec[] => chunkBody(parts).map((b, i) => text(b, contd(heading, i), panel));

  async function convert(page: PageContent, b: Block, i: number): Promise<Spec[]> {
    const w = where(page.slug, i, b.type);
    switch (b.type) {
      case "prose":
        return bodies(b.heading ?? "", b.paragraphs.map((p) => plain(p, w)));

      case "list": {
        const items = b.items.map((x, n) => `${b.ordered ? `${n + 1}.` : "-"} ${inlineText(x, w)}`);
        const head = b.intro ? [plain(b.intro, w)] : [];
        return [text([...head, items.join("\n")].join("\n\n"), b.heading ?? "")];
      }

      case "links": {
        const variant = b.variant ?? "card";
        const lead: Spec[] = [];
        let heading = b.heading ?? "";
        // in-page links (#name) stay; the section with the matching heading gets that anchor (see withAnchors)
        const items = b.items;
        if (!items.length) return [];
        for (const x of items) {
          if (!isSafeHref(x.href)) throw new Error(`${w}: unsafe link ${x.href}`);
          noteAlt(x.image, variant === "logo" || x.image ? `${x.title} logo` : undefined);
        }
        const withNote = items.map((x) => {
          const doc = docInfo(x.href);
          return { ...x, note: [doc ? doc.label : x.tag, x.description].filter(Boolean).join(": ") };
        });
        // a "title lists and user guides" list pairs each publisher with its files: draw it as a table
        const grid = variant === "list" ? documentGrid(page, b, items) : null;
        if (grid) return grid;
        if (variant === "list" || variant === "pill") {
          const longNote = withNote.some((x) => x.note.length > 200);
          if (!longNote) {
            if (b.intro) {
              lead.push(text(plain(b.intro, w), heading));
              heading = "";
            }
            return [...lead, ...linksFrom(withNote.map((x) => ({ label: x.title, href: x.href, note: x.note })), { heading, columns: variant === "pill" ? "3" : items.length > 8 ? "2" : "1" })];
          }
        }
        // logo, card, and list pages whose notes are too long for a link row: cards
        const cards: Card[] = [];
        for (const x of withNote) cards.push({ title: x.title, text: x.note, href: x.href, mediaId: x.image ? await media(x.image) : null, alt: x.image ? `${x.title} logo` : "" });
        return cardsFrom(cards, { heading, intro: b.intro, columns: variant === "logo" ? "4" : variant === "card" ? "3" : "2" });
      }

      case "gallery": {
        const lead: Spec[] = [];
        let heading = b.heading ?? "";
        if (b.intro) {
          lead.push(text(plain(b.intro, w), heading));
          heading = "";
        }
        const imgs = [];
        for (const x of b.images) {
          noteAlt(x.image, x.alt);
          imgs.push({ mediaId: await media(x.image), alt: x.alt, caption: x.caption ?? "" });
        }
        const columns = b.shape === "wide" ? "2" : b.shape === "auto" ? "3" : "4";
        return [...lead, ...chunks(imgs, 24).map((part, n) => ({ type: "gallery" as const, data: { heading: contd(heading, n), columns, images: part } }))];
      }

      case "callout": {
        const out: Spec[] = [text(b.body ? plain(b.body, w) : "", inlineText(b.title, w), true)];
        const doc = docInfo(b.href);
        if (doc) out.push({ type: "file", data: { mediaId: doc.mediaId, title: fit(b.cta || doc.title, 200, "file title"), description: "" } });
        else if (b.href) out.push({ type: "button", data: { label: b.cta || "Open", href: b.href, variant: "primary" } });
        return out;
      }

      case "launch": {
        const out: Spec[] = [text(b.body ? plain(b.body, w) : "", inlineText(b.title, w), true)];
        out.push({ type: "button", data: { label: b.cta || `Open ${b.title}`.slice(0, 80), href: b.href, variant: "primary" } });
        return out;
      }

      case "table":
        return [tableSpec({ heading: b.heading, caption: b.intro, columns: b.columns, rows: b.rows })];

      case "faq":
        return bodies(b.heading ?? "", b.items.map((x) => `### ${inlineText(x.q, w)}\n\n${plain(x.a, w)}`));

      case "entries": {
        const parts: string[] = b.intro ? [plain(b.intro, w)] : [];
        for (const e of b.items) {
          const lines = [`### ${inlineText(e.title, w)}`];
          if (e.meta) lines.push(plain(e.meta, w));
          for (const p of e.body) lines.push(plain(p, w));
          if (e.href) {
            if (!isSafeHref(e.href)) throw new Error(`${w}: unsafe link ${e.href}`);
            const doc = docInfo(e.href);
            lines.push(mdLink(doc ? `Open the file (${doc.label})` : "Open the link", e.href, w));
          }
          parts.push(lines.join("\n\n"));
        }
        return bodies(b.heading ?? "", parts);
      }
    }
  }

  // ── pages ──
  type PageSpec = { slug: string; title: string; sections: Spec[] };
  const pageSpecs: PageSpec[] = [];

  const byParent = new Map<string, PageContent[]>();
  for (const p of c.pages) if (p.parent) byParent.set(p.parent, [...(byParent.get(p.parent) ?? []), p]);

  for (const p of c.pages) {
    const sections: Spec[] = [text(plain(p.summary, p.slug))];
    for (const [i, b] of p.blocks.entries()) sections.push(...(await convert(p, b, i)));
    const kids = byParent.get(p.slug) ?? [];
    if (kids.length && !p.blocks.some((b) => b.type === "links" && b.items.some((x) => x.href === `/${kids[0].slug}`))) {
      sections.push(...linksFrom(kids.map((k) => ({ label: k.title, href: `/${k.slug}`, note: fit(k.summary, 200, "child page summary") })), { heading: "In this section", columns: "2" }));
    }
    withAnchors(p.slug, sections);
    pageSpecs.push({ slug: p.slug, title: p.title, sections });
  }

  // hand-built pages
  const { site, external } = c.site;
  const ICON_BY_FACILITY: Record<string, (typeof CARD_ICONS)[number]> = {
    "Virtual Learning Resource Lab (VLRL)": "video",
    "Institutional Repository (IR)": "database",
    "Internet / Wi-Fi to access e-resources": "globe",
    "Maker spaces, Creative Commons & collaborative workspaces": "users",
    "Digital lending & smart e-reading zone": "book",
    "National Digital Library e-books access": "library",
    "Institutional memberships": "layers",
    "Library website": "globe",
    "Special facilities for differently-abled users": "users",
    "e-Resources from the VTU Consortium": "layers",
  };
  const FACILITIES = Object.keys(ICON_BY_FACILITY);
  const SERVICES: [string, (typeof CARD_ICONS)[number]][] = [
    ["Book issue / return & reference service", "book"],
    ["Reprography, inter-library loan & literature search", "file"],
    ["Printing and scanning", "file"],
    ["Book Bank service", "library"],
    ["OPAC: Online Public Access Catalogue", "search"],
    ["Information literacy, user orientation programmes", "graduation"],
    ["Remote access to e-resources, 24x7", "globe"],
    ["Question Point: Ask the Librarian, 24x7", "message"],
    ["Research and publishing support", "database"],
    ["Publication, research-productivity & impact tools", "newspaper"],
    ["Originality / anti-plagiarism check tools", "search"],
    ["Document delivery services", "download"],
    ["Consultancy and research advisory", "users"],
    ["Previous years' question papers, 24x7", "clock"],
  ];

  // about
  {
    const w = "about-msrit-library";
    const totalArea = c.site.libraries.reduce((s, l) => s + l.area, 0);
    const seats = c.site.libraries.reduce((s, l) => s + l.seats, 0);
    noteAlt(site.buildingPhoto, "Library block at Ramaiah Institute of Technology");
    const libCards: Card[] = c.site.libraries.map((l) => ({
      title: l.name,
      icon: "library",
      text: fit(`${l.location}. ${l.disciplines}. ${l.seats} reading seats, ${l.systems} digital library systems, carpet area ${l.area} m\u00b2.${l.extra.length ? ` ${l.extra.join("; ")}.` : ""}`, 600, "library card text"),
    }));
    pageSpecs.push({
      slug: w,
      title: "About MSRIT Library",
      sections: [
        text("A centrally air-conditioned, fully automated library with state-of-the-art technology, holding knowledge resources in engineering, technology, management and allied subjects."),
        text(
          [
            "The Library began its existence in 1962. With its modern collection, knowledge resources and innovative information services, it fills an essential role for students, faculty and the surrounding community in their intellectual pursuits.",
            "It is a centrally air-conditioned, fully automated library with state-of-the-art technological applications and a carpet area of 1,762 sq. metres. It holds knowledge resources predominantly related to engineering, technology, management and allied subjects.",
            'Following the Fourth Law of Library Science: "Save the time of the reader": MSRIT libraries are divided into six libraries apart from the departmental libraries. All of them are controlled and maintained by the Main Library (Library and Information Centre-1).',
          ].join("\n\n"),
          "Serving MSRIT since 1962",
        ),
        tableSpec({
          heading: "The library in numbers",
          columns: ["Measure", "Value"],
          rows: [
            ["Founded", String(site.founded)],
            ["Libraries", String(c.site.libraries.length)],
            ["Reading seats", seats.toLocaleString("en-IN")],
            ["Unit carpet area", `${Math.round(totalArea).toLocaleString("en-IN")} m\u00b2`],
          ],
        }),
        { type: "image", data: { mediaId: await media(site.buildingPhoto), alt: "Library block at Ramaiah Institute of Technology", caption: "Ramaiah Institute of Technology, MSR Nagar, Bengaluru.", size: "wide" } },
        ...cardsFrom(libCards, { heading: "Six libraries, one catalogue", columns: "3" }),
        tableSpec({
          heading: "The libraries at a glance",
          caption: "Reading seats, digital library systems and carpet area of each library.",
          columns: ["Library", "Location", "Reading seats", "Digital systems", "Carpet area (m\u00b2)"],
          rows: c.site.libraries.map((l) => [l.name, l.location, String(l.seats), String(l.systems), l.area.toLocaleString("en-IN", { maximumFractionDigits: 2 })]),
        }),
        tableSpec({
          heading: "Borrowing & fines",
          caption: "What each kind of member may borrow, and what late or lost books cost.",
          columns: ["Member", "Rule"],
          rows: [
            ["Students", c.privileges.students],
            ["Faculty & staff", c.privileges.faculty],
            ["Fines & losses", c.privileges.fines],
          ],
        }),
        text(c.rules.map((r, n) => `${n + 1}. ${inlineText(r, w)}`).join("\n"), "Library rules"),
        text("Thank you for following these guidelines to keep the library a productive place for everyone. Opening hours are on the Facilities & Services page.\n\n" + mdLink("Facilities & Services", "/about-facilities-services", w)),
      ],
    });
  }

  // team
  {
    const w = "about-library-team";
    const all = [...c.team.leadership, ...c.team.professional, ...c.team.semiProfessional, ...c.team.supporting];
    const group = async (heading: string, people: Person[], columns: "2" | "3" | "4"): Promise<Spec[]> => {
      const withPhoto = people.filter((x) => x.photo);
      const without = people.filter((x) => !x.photo);
      const imgs = [];
      for (const x of withPhoto) {
        noteAlt(x.photo, x.name);
        const caption = [x.name, [x.role, x.org].filter(Boolean).join(", ") + (x.qualifications ? `. ${x.qualifications}` : "")].join(", ");
        imgs.push({ mediaId: await media(x.photo!), alt: x.name, caption });
      }
      const out: Spec[] = chunks(imgs, 24).map((part, n) => ({ type: "gallery" as const, data: { heading: contd(heading, n), columns, shape: "portrait", images: part } }));
      if (without.length) out.push(tableSpec({ heading: withPhoto.length ? "" : heading, columns: ["Name", "Role"], rows: without.map((x) => [x.name, [x.role, x.org].filter(Boolean).join(", ")]) }));
      return out;
    };
    pageSpecs.push({
      slug: w,
      title: "Library Team",
      sections: [
        text(`${all.length} people keep six libraries, the catalogue and every e-resource running for the MSRIT community.`),
        ...(await group("Leadership", c.team.leadership, "4")),
        ...(await group("Professional team", c.team.professional, "4")),
        ...(await group("Semi-professional team", c.team.semiProfessional, "4")),
        ...(await group("Supporting team", c.team.supporting, "4")),
        ...linksFrom([{ label: "Dr. K. R. Mulla, Chief Librarian: Vidwan profile", href: "https://vidwan.inflibnet.ac.in/profile/102266", note: "INFLIBNET expert profile" }], { heading: "Profiles", columns: "1" }),
      ],
    });
  }

  // messages
  {
    const w = "about-messages";
    const sections: Spec[] = [text("Words from the Gokula Education Foundation and the leadership of Ramaiah Institute of Technology on the place of the library in campus life.")];
    for (const m of c.team.messages) {
      noteAlt(m.photo, m.name);
      sections.push({ type: "image", data: { mediaId: await media(m.photo), alt: m.name, caption: "", size: "half" } });
      const lines = [bold(m.role, w)];
      if (m.note) lines.push(inlineText(m.note, w));
      lines.push(plain(m.message, w));
      if (m.href) {
        if (!isSafeHref(m.href)) throw new Error(`${w}: unsafe link ${m.href}`);
        lines.push(mdLink("Governance, msrit.edu", m.href, w));
      }
      sections.push(text(lines.join("\n\n"), inlineText(m.name, w), true));
    }
    pageSpecs.push({ slug: w, title: "Messages", sections });
  }

  // vision, mission, objectives
  pageSpecs.push({
    slug: "about-vision-mission-objectives",
    title: "Vision, Mission & Objectives",
    sections: [
      text("The RIT Library System provides collection resources and services to the students and faculty of Ramaiah Institute of Technology, an integral part and intellectual resource of the academic community."),
      text('"To provide comprehensive resources and services in support of the research and teaching needs of the college community."', "Vision", true),
      text(
        [
          "To understand the research, teaching and learning needs of its users.",
          "Build collections and create tools to support research, teaching and learning.",
          "Provide access to and promote the discovery and use of local and external information resources.",
          "Ensure the preservation and long-lasting availability of library collections and resources.",
        ]
          .map((x, n) => `${n + 1}. ${x}`)
          .join("\n"),
        "Mission: what we commit to",
      ),
      text(
        [
          "The Library and Information Centre's primary objective is to support the development of knowledge management in Engineering, Science, Technology and related fields.",
          "To achieve this, the Centre maintains a close relationship with the Institute's students, faculty, researchers and staff so that information services are delivered in an informed and integrated manner.",
          "The Centre selects, collects, organises, preserves, manages and provides access to information sources in print, non-print and digital forms, irrespective of their physical location, to facilitate scholarly pursuit, learning, teaching and research. It also encourages access to the rapidly growing digital collection of primary and secondary information sources.",
          "The Centre strives to provide quality collections and resources, user facilities and library staff that foster an environment conducive to study and research.",
          "It offers a range of networked information and document delivery services that promote collaborative learning, scholarship and study.",
          "The Centre collaborates with other libraries and networks to optimise access to the knowledge base.",
        ].join("\n\n"),
        "Objectives: how we work",
      ),
    ],
  });

  // facilities and services
  {
    const w = "about-facilities-services";
    pageSpecs.push({
      slug: w,
      title: "Facilities & Services",
      sections: [
        text("Spaces, technology and expert help, from book loans and the OPAC to plagiarism checks and research advisory."),
        tableSpec({
          heading: "Opening hours",
          caption: "All times are Indian Standard Time.",
          columns: ["When", "Days", "Hours"],
          rowHeaders: false,
          rows: [c.site.hours.regular, c.site.hours.exam, c.site.hours.circulation].flatMap((g) => g.rows.map((r) => [g.label, r.days, r.time])),
        }),
        ...cardsFrom(FACILITIES.map((t) => ({ title: t, icon: ICON_BY_FACILITY[t] })), { heading: "Spaces & infrastructure", columns: "3" }),
        ...cardsFrom(SERVICES.map(([t, icon]) => ({ title: t, icon })), { heading: "How we help", columns: "3" }),
        ...((await docByTitle(/pocketlib/i))
          ? [{ type: "file" as const, data: { mediaId: (await docByTitle(/pocketlib/i))!.mediaId, title: "PocketLib app", description: "The leaflet the library home page links to, about reading library e-books with the PocketLib app." } }]
          : []),
      ],
    });
  }

  // contact
  {
    const w = "contact-us";
    const hours = [...c.site.hours.regular.rows, ...c.site.hours.circulation.rows.map((r) => ({ ...r, days: `Circulation, ${r.days}` }))];
    pageSpecs.push({
      slug: w,
      title: "Contact Us",
      sections: [
        text("Reach the Chief Librarian's office, or find the library nearest your department."),
        { type: "contact", data: { heading: "Write to us", useSite: false, email: site.email, phone: "", address: site.address, hours, mapUrl: "https://www.google.com/maps?q=Ramaiah+Institute+of+Technology,+MSR+Nagar,+Bengaluru" } },
        ...cardsFrom(
          [
            { title: "Ask a Librarian", text: "Send a reference or research question through the online form and get a reply by email.", href: "/ask-a-librarian", icon: "message" },
            { title: "Exam-period hours", text: "Extended opening hours during SE examination days are listed under Facilities & Services.", href: "/about-facilities-services", icon: "clock" },
          ],
          { columns: "2" },
        ),
        ...cardsFrom(c.site.libraries.map((l) => ({ title: l.name, text: l.location, icon: "map" as const })), { heading: "Where to find us", columns: "3" }),
      ],
    });
  }

  // ask a librarian
  pageSpecs.push({
    slug: "ask-a-librarian",
    title: "Ask a Librarian",
    sections: [
      text("Stuck on a search, can't get into an e-journal, or need help with a research paper? Send us your question and a librarian will get back to you."),
      ...cardsFrom(
        [
          { title: "Finding material", text: "Books, journals, standards, theses and back volumes.", icon: "search" },
          { title: "Literature search", text: "Database strategies across IEEE, Springer, ASME and more.", icon: "database" },
          { title: "Plagiarism & publishing", text: "Originality checks, journal selection, impact metrics.", icon: "file" },
        ],
        { heading: "We can help with", columns: "3" },
      ),
      text(
        [
          `Use the form below the page text: give your name, email address, your category (student, teaching staff, non teaching staff or other) and your question. You can also email the Chief Librarian at ${mdLink(site.email, `mailto:${site.email}`, "ask-a-librarian")}.`,
          "Questions are answered by the library team during working hours (Mon to Sat, 8 AM to 9 PM). For urgent help, visit the circulation desk at the Main Library, ESB-II 4th level.",
        ].join("\n\n"),
        "How to reach a librarian",
        true,
      ),
      ...linksFrom(
        [
          { label: "Email the Chief Librarian", href: `mailto:${site.email}`, note: site.email },
          { label: "Search the library catalogue (OPAC)", href: external.opac, note: "Check whether a title is on the shelf and in which library" },
          { label: "Library membership form", href: external.membershipForm, note: "Apply to become a library member" },
          { label: "Feedback and suggestions form", href: external.feedbackForm, note: "Suggest a title or tell us how to improve" },
          { label: "Remote access to e-resources", href: external.remoteAccess, note: "Sign in to VTU Consortium e-resources from home" },
        ],
        { heading: "Forms and quick links", columns: "1" },
      ),
    ],
  });

  // recent publications
  {
    const w = "recent-publications";
    const pubs = c.publications;
    const cite = (p: (typeof pubs)[number]) => {
      const i = p.citation.lastIndexOf(p.doi);
      if (i < 0 || i + p.doi.length !== p.citation.length) throw new Error(`${w}: citation does not end with its DOI: ${p.title}`);
      const body = p.citation.slice(0, i).trim();
      return `${plain(body, w)} ${mdLink(p.doi, p.doi, w)}`;
    };
    const short = (p: (typeof pubs)[number]) => {
      const first = p.authors.split(",")[0]?.trim() ?? p.authors;
      return `${first} et al., ${p.journal}, ${p.year}`;
    };
    pageSpecs.push({
      slug: w,
      title: "Recent Publications",
      sections: [
        text(`${pubs.length} recent journal articles by MSRIT faculty and researchers, with DOI links and ready-to-copy APA citations.`),
        { type: "button", data: { label: "Explore the full repository (IR@MSRIT)", href: external.cris, variant: "primary" } },
        ...linksFrom(pubs.map((p) => ({ label: fit(inlineText(p.title, w), 160, "publication title"), href: p.doi, note: fit(short(p), 200, "publication note") })), { heading: "Journal articles", columns: "1" }),
        ...bodies("Full citations (APA)", pubs.map(cite)),
      ],
    });
  }

  // resource finder
  {
    const w = "resources";
    const order = ["e-Resources", "Research", "Learning", "Discover"];
    const groups = [...new Set(c.resources.map((r) => r.group))].sort((x, y) => (order.indexOf(x) + 1 || 99) - (order.indexOf(y) + 1 || 99));
    const letter = (t: string) => (/^[a-z]/i.test(t) ? t[0].toUpperCase() : "0-9");
    const sections: Spec[] = [text(`${c.resources.length} databases, journals, repositories and tools the library links to, grouped by where they belong and listed A to Z.`)];
    for (const g of groups) {
      const items = c.resources.filter((r) => r.group === g);
      const parts = chunks(items, 60);
      for (const part of parts) {
        const heading = parts.length === 1 ? g : `${g}, ${letter(part[0].title)} to ${letter(part[part.length - 1].title)}`;
        sections.push({
          type: "links",
          data: {
            heading,
            columns: "2",
            links: part.map((r) => ({ label: fit(inlineText(r.title, w), 160, "resource title"), href: r.href, note: fit([r.tag, r.description].filter(Boolean).join(": "), 200, "resource note") })),
          },
        });
      }
    }
    pageSpecs.push({ slug: w, title: "Resource Finder", sections });
  }

  // ── validate everything before touching the database ──
  const seenSlugs = new Set<string>();
  const prepared = pageSpecs.map((p) => {
    if (seenSlugs.has(p.slug)) throw new Error(`Duplicate slug ${p.slug}`);
    seenSlugs.add(p.slug);
    if (!SLUG_RE.test(p.slug)) throw new Error(`Bad slug ${p.slug}`);
    if (p.slug === "home") throw new Error("The home page must not be imported.");
    if (p.sections.length > 80) throw new Error(`${p.slug}: ${p.sections.length} sections, the limit is 80.`);
    const sections = p.sections.map((s, n) => {
      const r = sectionSchemas[s.type].safeParse(s.data);
      if (!r.success) {
        const issue = r.error.issues[0];
        throw new Error(`${p.slug} section ${n + 1} (${s.type}) is invalid: ${issue.message} at ${issue.path.join(".")}`);
      }
      return { type: s.type, hidden: false, data: r.data as unknown };
    });
    return { slug: p.slug, title: p.title, sections };
  });
  for (const p of prepared) slugs.add(p.slug);

  // every link to a page of this site must land on a page that exists (or an application route, or an uploaded file)
  {
    const broken: string[] = [];
    const known = (h: string) => {
      const path0 = h.split(/[#?]/)[0];
      if (path0 === "/" || path0 === "") return true;
      const first = path0.slice(1).split("/")[0];
      return slugs.has(first) || APP_ROUTES.has(first) || first === "files";
    };
    for (const p of prepared)
      for (const sec of p.sections) {
        const hrefs: string[] = [];
        const d = sec.data as Record<string, unknown>;
        mapStrings(d, (x) => {
          if (/^\/[^/]/.test(x) || x === "/") hrefs.push(x);
          for (const m of x.matchAll(/\]\((\/[^)\s]*)\)/g)) hrefs.push(m[1]);
          return x;
        });
        for (const h of hrefs) if (!known(h)) broken.push(`${p.slug}: ${h}`);
      }
    if (broken.length) throw new Error(`Links to pages that do not exist:\n  ${[...new Set(broken)].join("\n  ")}`);
  }

  // ── navigation, checked before anything is written ──
  const navItems: NavItem[] = [];
  const badHrefs: string[] = [];
  const checkHref = (h: string) => {
    if (!isSafeHref(h)) badHrefs.push(h);
    else if (h.startsWith("/") && !slugs.has(h.slice(1).split(/[#?]/)[0]) && !APP_ROUTES.has(h.slice(1).split(/[#?/]/)[0])) badHrefs.push(h);
  };
  for (const n of c.nav) {
    if (n.href === "/") continue; // the header adds Home itself
    if (n.href) {
      checkHref(n.href);
      navItems.push({ label: n.label, href: n.href });
    } else {
      navItems.push({
        label: n.label,
        groups: (n.columns ?? []).map((col) => ({
          heading: col.title,
          links: col.links.map((l) => {
            checkHref(l.href);
            return l.description ? { label: l.label, href: l.href, note: l.description } : { label: l.label, href: l.href };
          }),
        })),
      });
    }
  }
  if (badHrefs.length) throw new Error(`Menu links that do not resolve to an imported page: ${badHrefs.join(", ")}`);

  const result = { created: 0, updated: 0, unchanged: 0, skipped: [] as string[] };
  const sectionCounts: Record<string, number> = {};

  for (const p of prepared) {
    const sections = p.sections.map((s) => ({ id: randomUUID(), ...s }));
    const [existing] = await db.select().from(schema.pages).where(and(eq(schema.pages.slug, p.slug), isNull(schema.pages.departmentId)));
    const note = `${IMPORT_NOTE} from the previous library website`;

    const publish = async (pageId: string) => {
      const snapshot = snapshotSchema.parse({ title: p.title, sections });
      const [v] = await db.insert(schema.pageVersions).values({ pageId, snapshot, publishedBy: actorId, note, createdBy: actorId }).returning();
      await db.update(schema.pages).set({ status: "published", publishedVersionId: v.id, updatedAt: new Date() }).where(eq(schema.pages.id, pageId));
    };
    const insertSections = (pageId: string) =>
      db.insert(schema.sections).values(sections.map((s, i) => ({ id: s.id, pageId, type: s.type, order: i, data: s.data as never, hidden: false, createdBy: actorId })));

    if (!existing) {
      const [row] = await db
        .insert(schema.pages)
        .values({ title: p.title, slug: p.slug, departmentId: null, menuOrder: 0, showInMenu: false, visibility: "public", createdBy: actorId })
        .returning();
      await insertSections(row.id);
      await publish(row.id);
      result.created++;
    } else {
      const [live] = existing.publishedVersionId ? await db.select().from(schema.pageVersions).where(eq(schema.pageVersions.id, existing.publishedVersionId)) : [];
      const ours = !existing.deletedAt && existing.status === "published" && !!live?.note?.startsWith(IMPORT_NOTE);
      const draft = ours ? await readDraft(existing.id, db) : [];
      if (!ours || hasUnpublishedChanges(existing, draft, live!.snapshot)) {
        result.skipped.push(p.slug);
        continue;
      }
      const same = contentHash(p.title, sections) === contentHash(existing.title, draft);
      if (same) {
        result.unchanged++;
      } else {
        await db.update(schema.sections).set({ deletedAt: new Date() }).where(and(eq(schema.sections.pageId, existing.id), isNull(schema.sections.deletedAt)));
        await db.update(schema.pages).set({ title: p.title, updatedAt: new Date() }).where(eq(schema.pages.id, existing.id));
        await insertSections(existing.id);
        await publish(existing.id);
        result.updated++;
      }
    }
    // counted from what is live now only for pages this run wrote or confirmed
    for (const s of sections) sectionCounts[s.type] = (sectionCounts[s.type] ?? 0) + 1;
  }

  // ── retire the older sample pages this import replaces ──
  let retired = 0;
  for (const slug of SUPERSEDED_SEED_SLUGS) {
    const [row] = await db.select().from(schema.pages).where(and(eq(schema.pages.slug, slug), isNull(schema.pages.departmentId), isNull(schema.pages.deletedAt)));
    if (!row?.publishedVersionId) continue;
    const [v] = await db.select().from(schema.pageVersions).where(eq(schema.pageVersions.id, row.publishedVersionId));
    if (v?.note !== SEED_SITE_NOTE || hasUnpublishedChanges(row, await readDraft(row.id, db), v.snapshot)) continue;
    await db.update(schema.pages).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(schema.pages.id, row.id));
    retired++;
  }

  // ── site.nav ──
  const NAV_KEY = "site.nav";
  const STATE_KEY = "import.msritlibrary";
  const navHash = createHash("sha256").update(stableStringify(navItems)).digest("hex").slice(0, 24);
  const rows = await db.select().from(schema.settings).where(inArray(schema.settings.key, [NAV_KEY, STATE_KEY]));
  const curNav = rows.find((r) => r.key === NAV_KEY);
  const curState = rows.find((r) => r.key === STATE_KEY)?.value as { navHash?: string } | undefined;
  const curHash = curNav ? createHash("sha256").update(stableStringify(curNav.value)).digest("hex").slice(0, 24) : null;
  const navEmpty = !curNav || (Array.isArray(curNav.value) && curNav.value.length === 0);
  let navResult: string;
  if (navEmpty || (curState?.navHash && curHash === curState.navHash)) {
    if (curHash === navHash) navResult = "unchanged";
    else {
      for (const [key, value] of [[NAV_KEY, navItems], [STATE_KEY, { navHash }]] as const) {
        await db
          .insert(schema.settings)
          .values({ key, value: value as never, updatedBy: actorId })
          .onConflictDoUpdate({ target: schema.settings.key, set: { value: value as never, updatedAt: new Date(), updatedBy: actorId } });
      }
      navResult = navEmpty ? "written" : "updated";
    }
  } else navResult = "kept (edited by someone else)";

  // ── crawl completeness check (optional: only when the crawl folder is next to this repo) ──
  const crawlDir = process.env.MSRIT_CRAWL_DIR ?? path.resolve(process.cwd(), "..", "msrit-library", "_extract", "pages");
  const crawlNotes: string[] = [];
  if (existsSync(crawlDir)) {
    const crawled = readdirSync(crawlDir).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3));
    for (const s of crawled) {
      if (slugs.has(s) || (s === HUB.from && slugs.has(HUB.to))) continue;
      if (SKIPPED_CRAWL_PAGES[s]) crawlNotes.push(`skipped ${s}: ${SKIPPED_CRAWL_PAGES[s]}`);
      else throw new Error(`Crawl page "${s}" is neither imported nor on the skip list.`);
    }
  }

  const total = Object.values(sectionCounts).reduce((a, b) => a + b, 0);
  console.log(`Library content import: ${prepared.length} pages (${result.created} created, ${result.updated} updated, ${result.unchanged} unchanged, ${result.skipped.length} left alone${result.skipped.length ? `: ${result.skipped.join(", ")}` : ""}).`);
  console.log(`  sections written or confirmed: ${total} (${Object.entries(sectionCounts).map(([k, v]) => `${k} ${v}`).join(", ")})`);
  console.log(`  images: ${mediaStats.created} added, ${mediaStats.reused} reused. Menu: ${navItems.length} items, ${navResult}. Retired older sample pages: ${retired}.`);
  console.log(`  documents: ${docStats.created} uploaded, ${docStats.reused} already there, ${docUrlByKey.size} linked from pages; ${docStats.dead.length} kept on their old address (dead or not downloaded)${docStats.dead.length ? `: ${docStats.dead.join(", ")}` : ""}${docStats.missingFile.length ? `; files missing on disk: ${docStats.missingFile.join(", ")}` : ""}.`);
  for (const f of fits) console.log(`  note: ${f}`);
  for (const n of crawlNotes) console.log(`  ${n}`);
}

// run directly: npx tsx --conditions react-server scripts/seed-library-content.ts
if (/seed-library-content\.[cm]?[tj]s$/.test((process.argv[1] ?? "").replace(/\\/g, "/"))) {
  main()
    .then(() => process.exit(0))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
