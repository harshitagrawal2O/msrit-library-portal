/**
 * Compares the portal's published site pages with the live Wix site (scripts/content/live-snapshot.json) and writes
 * docs/CONTENT_COVERAGE.md: page by page, the source address, the portal path, a status and what is missing.
 *
 *   npx tsx --conditions react-server scripts/content/coverage.ts        (reads the database named by PGLITE_DIR / DATABASE_URL)
 *
 * A text line of the live page counts as present when it appears word for word in the portal page, or when at least 80% of
 * its words do; a longer description counts as "condensed" when 50% to 80% of its words do (the import shortened some descriptions). Links are compared by address (document links by the stored copy),
 * pictures by their file id. Menu, footer and "Up" buttons of the Wix template are not counted.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "../../src/db";
import { snapshotSchema } from "../../src/lib/cms/sections";
import { docKey, type DocEntry } from "./fetch-documents";

const HERE = import.meta.dirname ?? __dirname;
const ROOT = path.resolve(HERE, "..", "..");
const OUT = path.join(ROOT, "docs", "CONTENT_COVERAGE.md");

type Live = { slug: string; url: string; lastmod: string; title: string; lines: { tag: string; text: string }[]; links: { text: string; href: string }[]; images: { src: string; alt: string }[] };

/** live slug -> how the portal covers it */
const MAP: Record<string, { portal?: string; note: string; skip?: boolean }> = {
  home: { portal: "/", note: "Native home page (src/components/public/home/home-page.tsx), compared against its text and links." },
  coursepack: { portal: "/coursepacks-about", note: "The old hub page now lives at /coursepacks-about; /coursepack redirects to the course packs library (/course-packs)." },
  "aicte-prefered-oss": { portal: "/commercial-softwares-oss", note: "Same content as Open Source Software (AICTE); the old address redirects." },
  "msrit-innovations": { portal: "/svce-innovations", note: "Renamed on the live site; the old address redirects." },
  "about-library-team": { note: "The Wix page repeats a placeholder entry (Mrs. Eeramma, 5th) four times with different photos; the portal keeps the people once." },
  "about-facilities-services": { note: "The \"Library timings\" picture of the Wix page is written out as the Opening hours table." },
  "about-vision-mission-objectives": { note: "The three pictures on the live page are decorative backgrounds." },
  "ask-a-librarian": { note: "The portal page also carries the working form (stored in the database, mailed to the Chief Librarian)." },
  blank: { note: "Empty placeholder page on the live site.", skip: true },
  "blank-1": { note: "Empty placeholder page on the live site.", skip: true },
  "copy-of-bs": { note: "Wix duplicate or draft (title \"Table codes\"), not in the menu, mostly a copy of the Career Resources text.", skip: true },
  "copy-of-cet": { note: "Wix duplicate or draft: a long list of e-book titles, not in the menu.", skip: true },
  ndli: { note: "Empty on the live site (no text, links or pictures in the page).", skip: true },
  nptel: { note: "Empty on the live site (no text, links or pictures in the page).", skip: true },
  "khan-academy": { note: "Empty on the live site (no text, links or pictures in the page).", skip: true },
  challenges: { note: "Shows only \"Programs: No available programs\" (a Wix app placeholder).", skip: true },
  notifications: { note: "A Wix notifications widget with no text of its own.", skip: true },
};
/** Pages whose pictures are only the icons of the Wix link tiles (course packs and KCET guides). */
const TILE_ICONS = /^(?:coursepack-|coursepadk-|multivariate-|copy-of-khan|kcet|coursrpack|scopus-indexed|eresources-open|articles-of)/;
const NOISE_LINK = /^(?:#|\.\/#)|\/#comp-|#up$|^https?:\/\/(?:www\.)?msritlibrary\.org\/?$/;

const norm = (s: string) => s.toLowerCase().replace(/&amp;/g, "&").replace(/[^a-z0-9\u0900-\u0cff]+/g, " ").trim();
const words = (s: string) => norm(s).split(" ").filter((w) => w.length > 2);

function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) for (const x of v) strings(x, out);
  else if (v && typeof v === "object") for (const x of Object.values(v)) strings(x, out);
  return out;
}

async function main() {
  const snap = JSON.parse(readFileSync(path.join(HERE, "live-snapshot.json"), "utf8")) as { pages: Live[] };
  const docs = (JSON.parse(readFileSync(path.join(HERE, "documents-manifest.json"), "utf8")) as { documents: DocEntry[] }).documents;
  const db = await getDb();

  const media = await db.select().from(schema.mediaFiles).where(isNull(schema.mediaFiles.deletedAt));
  const mediaById = new Map(media.map((m) => [m.id, m]));
  const mediaBySha = new Map(media.map((m) => [m.sha256, m]));
  const localDocUrl = (href: string) => {
    const d = docs.find((x) => x.key === docKey(href) && x.status === "ok");
    const m = d ? mediaBySha.get(d.sha256) : undefined;
    return m ? `/files/site/${m.id}` : null;
  };

  const localDoc = (h: string) => (DOC_RE.test(h) ? localDocUrl(h) : null);
  const rows = await db
    .select({ slug: schema.pages.slug, snapshot: schema.pageVersions.snapshot })
    .from(schema.pages)
    .innerJoin(schema.pageVersions, eq(schema.pageVersions.id, schema.pages.publishedVersionId))
    .where(and(isNull(schema.pages.deletedAt), isNull(schema.pages.departmentId), eq(schema.pages.status, "published")));
  type P = { text: string; tokens: Set<string>; hrefs: Set<string>; mediaStems: Set<string>; sections: number; tables: number; files: number };
  const portal = new Map<string, P>();
  const build = (title: string, secs: { type: string; data: unknown }[]): P => {
    const all = [title, ...strings(secs.map((s) => s.data))];
    const text = norm(all.join(" \n "));
    const hrefs = new Set<string>();
    const mediaStems = new Set<string>();
    for (const s of strings(secs.map((x) => x.data))) {
      if (/^(https?:|mailto:|tel:|\/|#)/i.test(s)) hrefs.add(s.trim());
      for (const m of s.matchAll(/\]\(([^)\s]+)\)/g)) hrefs.add(m[1]);
      const g = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ? mediaById.get(s) : undefined;
      if (g) mediaStems.add(g.originalName.replace(/\.[a-z0-9]+$/i, ""));
    }
    return { text, tokens: new Set(words(all.join(" "))), hrefs, mediaStems, sections: secs.length, tables: secs.filter((x) => x.type === "table").length, files: secs.filter((x) => x.type === "file").length };
  };
  for (const r of rows) {
    const snapParsed = snapshotSchema.parse(r.snapshot);
    portal.set(r.slug, build(snapParsed.title, snapParsed.sections.filter((s) => !s.hidden)));
  }
  // the home page is native: use its source text and its data
  {
    const files = ["src/components/public/home/home-page.tsx", "src/content/home-data.ts"].map((f) => path.join(ROOT, f)).filter(existsSync);
    const src = files.map((f) => readFileSync(f, "utf8")).join("\n");
    const lits = [...src.matchAll(/"([^"\n]{3,400})"|'([^'\n]{3,400})'|`([^`\n]{3,400})`/g)].map((m) => m[1] ?? m[2] ?? m[3]);
    portal.set("/", build("", [{ type: "text", data: lits }]));
  }

  const out: string[] = [];
  const stat = { complete: 0, partial: 0, missing: 0, skipped: 0 };
  const liveSlugs = new Set(snap.pages.map((p) => p.slug));
  const listed = new Set<string>();
  const lines: string[] = [];
  let totalLines = 0;
  let totalLineHits = 0;

  for (const lp of snap.pages) {
    const m = MAP[lp.slug];
    const portalSlug = m?.portal ? (m.portal === "/" ? "/" : m.portal.slice(1)) : lp.slug;
    const src = lp.url;
    if (m?.skip) {
      stat.skipped++;
      lines.push(`| ${src} | not imported | Skipped | ${m.note} |`);
      continue;
    }
    const pg = portal.get(portalSlug);
    if (!pg) {
      stat.missing++;
      lines.push(`| ${src} | ${m?.portal ?? "/" + lp.slug} | Missing | ${m?.note ?? "No such published page in the portal."} |`);
      continue;
    }
    listed.add(portalSlug);
    // text
    const missingLines: string[] = [];
    let hit = 0;
    let n = 0;
    let condensed = 0;
    for (const l of lp.lines) {
      const t = norm(l.text);
      if (t.length < 3 || /^(\d+|up|slide \d+)$/.test(t)) continue;
      n++;
      if (pg.text.includes(t)) {
        hit++;
        continue;
      }
      const w = words(l.text);
      const share = w.length ? w.filter((x) => pg.tokens.has(x)).length / w.length : 1;
      const hasNumber = w.some((x) => /^\d+$/.test(x)) || /\d/.test(l.text);
      if (share >= 0.8 || (hasNumber && w.length <= 4 && share >= 0.5)) {
        hit++;
        continue;
      }
      // the import shortened some descriptions: most of their key words are still on the page
      if (w.length >= 8 && share >= 0.5) {
        hit++;
        condensed++;
        continue;
      }
      missingLines.push(l.text);
    }
    // links
    const missingLinks: string[] = [];
    let linkN = 0;
    let anchorLinks = 0;
    for (const l of lp.links) {
      const h = l.href.trim();
      if (!h || NOISE_LINK.test(h)) continue;
      // links to a heading of the same page (#name) are checked by the importer (an anchor for every one); links to the
      // placeholder pages /blank and /blank-1 have no target
      if (h.includes("#") && (h.startsWith("#") || h.split("#")[0].replace(/\/$/, "").endsWith("/" + lp.slug))) {
        anchorLinks++;
        continue;
      }
      if (/msritlibrary\.org\/blank(?:-1)?\/?$/.test(h)) continue;
      linkN++;
      let ok = false;
      const doc = localDoc(h);
      if (doc) ok = pg.hrefs.has(doc) || [...pg.hrefs].some((x) => x === doc);
      else if (/^https?:\/\/(?:www\.)?msritlibrary\.org\//i.test(h)) {
        const p = h.replace(/^https?:\/\/(?:www\.)?msritlibrary\.org/i, "").split("#")[0] || "/";
        ok = pg.hrefs.has(p) || pg.hrefs.has(p.replace(/\/$/, "")) || pg.hrefs.has(h) || (p === "/coursepack" && pg.hrefs.has("/course-packs")) || (p === "/aicte-prefered-oss" && pg.hrefs.has("/commercial-softwares-oss")) || (p === "/msrit-innovations" && pg.hrefs.has("/svce-innovations"));
      } else {
        const bare = h.replace(/#.*$/, "").replace(/\/$/, "");
        ok = [...pg.hrefs].some((x) => x === h || x.replace(/#.*$/, "").replace(/\/$/, "") === bare);
        if (!ok && h.includes("#") && /^https?:\/\/(?:www\.)?msritlibrary\.org/.test(h)) ok = true;
      }
      if (!ok) missingLinks.push(`${l.text || "(image link)"} ${h.length > 90 ? h.slice(0, 90) + "..." : h}`);
    }
    // pictures
    const missingImgs: string[] = [];
    let imgN = 0;
    for (const im of lp.images) {
      if (TILE_ICONS.test(lp.slug)) break; // resource tile icons: the portal shows these as text cards
      const mm = /media\/([0-9a-z]+_[0-9a-z]+?)(?:~mv2)?\.(?:png|jpe?g|webp|gif|svg)/i.exec(im.src);
      if (!mm) continue; // video thumbnails and other hosts
      imgN++;
      if (![...pg.mediaStems].some((st) => st.includes(mm[1]) || mm[1].includes(st)) && !pg.text.includes(mm[1].toLowerCase())) {
        // an identical picture may have been stored under another file name: match by alt text as a fallback
        const alt = norm(im.alt);
        if (!(alt.length > 3 && pg.text.includes(alt))) missingImgs.push(mm[1]);
      }
    }
    totalLines += n;
    totalLineHits += hit;
    const lineGap = n ? (n - hit) / n : 0;
    let status = "Complete";
    if (lineGap > 0.1 || missingLinks.length > 2 || missingImgs.length > 2) status = "Partial";
    else if (missingLines.length || missingLinks.length || missingImgs.length) status = "Complete, minor gaps";
    if (status === "Partial") stat.partial++;
    else stat.complete++;
    const notes = [
      m?.note,
      `text ${hit}/${n}${condensed ? ` (${condensed} condensed)` : ""}`,
      `links ${linkN - missingLinks.length}/${linkN}${anchorLinks ? ` (+${anchorLinks} in-page anchors, restored as section anchors)` : ""}`,
      TILE_ICONS.test(lp.slug) ? "pictures: link-tile icons, shown as text cards" : `pictures ${imgN - missingImgs.length}/${imgN}`,
      pg.tables ? `${pg.tables} table${pg.tables > 1 ? "s" : ""}` : "",
      pg.files ? `${pg.files} file section${pg.files > 1 ? "s" : ""}` : "",
      missingLines.length ? `missing text: ${missingLines.slice(0, 4).map((x) => `"${x.slice(0, 70)}"`).join("; ")}${missingLines.length > 4 ? ` (+${missingLines.length - 4})` : ""}` : "",
      missingLinks.length ? `missing links: ${missingLinks.slice(0, 3).join("; ")}${missingLinks.length > 3 ? ` (+${missingLinks.length - 3})` : ""}` : "",
      missingImgs.length ? `missing pictures: ${missingImgs.slice(0, 3).join(", ")}${missingImgs.length > 3 ? ` (+${missingImgs.length - 3})` : ""}` : "",
    ].filter(Boolean);
    lines.push(`| ${src} | ${portalSlug === "/" ? "/" : "/" + portalSlug} | ${status} | ${notes.join(". ").replace(/\|/g, "/")} |`);
  }
  // portal pages with no live counterpart
  const extra = [...portal.keys()].filter((k) => k !== "/" && !listed.has(k) && !liveSlugs.has(k)).sort();

  out.push("# Content coverage: live site against the portal", "");
  out.push(`Source: https://www.msritlibrary.org (snapshot ${path.basename(path.join(HERE, "live-snapshot.json"))}, ${snap.pages.length} pages in its sitemap). Generated by \`scripts/content/coverage.ts\` from the portal database; do not edit by hand, re-run it.`, "");
  out.push(`Pages: ${stat.complete} complete, ${stat.partial} partial, ${stat.missing} missing, ${stat.skipped} skipped on purpose. Text lines found: ${totalLineHits} of ${totalLines}.`, "");
  out.push("How to read it: *text* counts the text lines of the live page found in the portal page (word for word, or 80% of the words; condensed means a long description kept in a shorter form, 50% to 80% of its words); *links* counts the links of the live page (a document link counts when the portal page links to the stored copy); *pictures* counts the Wix-hosted pictures. Menu, footer and \"Up\" buttons of the Wix template are not counted. A few Wix pages draw their text in the browser, so their server-rendered text is empty and only their links and pictures could be compared.", "");
  out.push("| Source URL | Portal path | Status | Notes |", "|---|---|---|---|", ...lines, "");
  out.push("## Pages that exist only in the portal", "", ...extra.map((s) => `- /${s}`), "");
  mkdirSync(path.dirname(OUT), { recursive: true });
  writeFileSync(OUT, out.join("\n"));
  console.log(`${OUT}: ${stat.complete} complete, ${stat.partial} partial, ${stat.missing} missing, ${stat.skipped} skipped. Text ${totalLineHits}/${totalLines}.`);
  process.exit(0);
}

const DOC_RE = /^https?:\/\/(?:www\.msritlibrary\.org\/_files\/|(?:docs|static)\.wixstatic\.com\/ugd\/)/i;

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
