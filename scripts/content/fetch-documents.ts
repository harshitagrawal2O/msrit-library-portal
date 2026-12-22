/**
 * One-off helper: finds every document the old Wix site links to (https://www.msritlibrary.org/_files/..., docs.wixstatic.com/ugd/...),
 * downloads it into scripts/content/files/ and writes scripts/content/documents-manifest.json with the original address,
 * title, type, size and SHA-256 of each file. The importer (scripts/seed-library-content.ts) uploads the files as site media
 * and points the page links at the local copies. A link that no longer works is recorded as "dead" and keeps its old address.
 *
 * Where it looks: scripts/content/library-content.json, scripts/content/live-snapshot.json (see snapshot-live.ts), the
 * hand-written additions in scripts/content/live-additions.json and, when present, the older standalone site and its crawl
 * (D:/New folder/msrit-library, or the folder in MSRIT_OLD_SITE_DIR).
 *
 *   npx tsx scripts/content/fetch-documents.ts            (downloads what is missing, re-checks nothing that is already on disk)
 *   npx tsx scripts/content/fetch-documents.ts --refresh  (downloads everything again)
 *
 * The files folder is listed in .gitignore; keep it on disk, the importer needs it.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const HERE = import.meta.dirname ?? __dirname;
const FILES = path.join(HERE, "files");
const MANIFEST = path.join(HERE, "documents-manifest.json");
const refresh = process.argv.includes("--refresh");

export type DocEntry = {
  /** Address without the query string: the identity of the document. */
  key: string;
  /** Every address variant seen (the old site adds ?dn=file name). */
  urls: string[];
  title: string;
  file: string;
  mime: string;
  size: number;
  sha256: string;
  status: "ok" | "dead";
  httpStatus: number;
  /** Slugs of the old site pages that link to it. */
  pages: string[];
};

export const DOC_URL = /^https?:\/\/(?:www\.msritlibrary\.org\/_files\/|(?:docs|static)\.wixstatic\.com\/ugd\/)[^\s"<>?#]*\.[a-z0-9]{2,5}(?:[?#][^\s"<>]*)?$/i;
export const docKey = (u: string) => u.trim().replace(/[?#].*$/, "");
const MIME: Record<string, string> = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv",
  zip: "application/zip",
};

const slugify = (s: string) =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70)
    .replace(/-+$/g, "");

/** Walks a JSON value; for every string that is a document address it reports the best nearby name (title, label or cta). */
function walk(v: unknown, page: string, hint = "", extra = "") {
  if (typeof v === "string") note(v, hint, page, extra);
  else if (Array.isArray(v)) for (const x of v) walk(x, page, hint, extra);
  else if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const name = [o.title, o.label, o.name, o.cta].find((x) => typeof x === "string" && x.trim()) as string | undefined;
    const more = [o.tag, o.description, o.note, o.meta].filter((x) => typeof x === "string" && x).join(": ");
    for (const x of Object.values(o)) walk(x, page, name ?? hint, name ? more : extra);
  }
}

type Found = { key: string; urls: Set<string>; titles: string[]; extras: string[]; pages: Set<string> };
const found = new Map<string, Found>();
function note(url: string, title: string, page: string, extra = "") {
  const u = url.trim();
  if (!DOC_URL.test(u)) return;
  const key = docKey(u);
  const f = found.get(key) ?? { key, urls: new Set(), titles: [], extras: [], pages: new Set() };
  f.urls.add(u);
  if (title) f.titles.push(title);
  if (extra) f.extras.push(extra);
  if (page) f.pages.add(page);
  found.set(key, f);
}

/** Title for a document: the file name the site gave it (?dn=), else the link text, else the file name. */
function titleOf(f: Found): string {
  const named = f.titles.find((x) => x && !/^click here$|^download$|^open$|^[<>\s]+$/i.test(x) && !/^[0-9a-f]{6}_[0-9a-f]{32}/.test(x));
  for (const u of f.urls) {
    const dn = /[?&]dn=([^&#]+)/.exec(u)?.[1];
    if (dn) {
      let name = dn;
      try {
        name = decodeURIComponent(dn);
      } catch {
        /* keep raw */
      }
      name = name.replace(/\.(pdf|xlsx?|docx?|pptx?|csv|zip)$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
      if (name.length > 3) return name;
    }
  }
  return named ?? decodeURIComponent(f.key.split("/").pop() ?? f.key);
}

function readJson(file: string) {
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
}

function collect() {
  // 1. the content export
  const c = readJson(path.join(HERE, "library-content.json"));
  if (c) {
    for (const p of c.pages as { slug: string }[]) walk(p, p.slug);
    walk({ ...c, pages: undefined }, "");
  }
  // 2. the live site snapshot (has link text)
  const live = readJson(path.join(HERE, "live-snapshot.json")) as { pages: { slug: string; links: { text: string; href: string }[] }[] } | null;
  if (live) for (const p of live.pages) for (const l of p.links) note(l.href, l.text, p.slug);
  // 3. hand-written additions
  const add = readJson(path.join(HERE, "live-additions.json"));
  if (add) walk(add, "");
  // 4. the older standalone site and its crawl
  const old = process.env.MSRIT_OLD_SITE_DIR ?? "D:/New folder/msrit-library";
  for (const sub of ["src/content", "_extract/pages", "_extract/embeds"]) {
    const dir = path.join(old, sub);
    if (!existsSync(dir)) continue;
    const walk = (d: string) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, e.name);
        if (e.isDirectory()) walk(full);
        else if (/\.(ts|json|md|html)$/.test(e.name) && statSync(full).size < 5_000_000) {
          const txt = readFileSync(full, "utf8");
          for (const m of txt.matchAll(/https?:\/\/(?:www\.msritlibrary\.org\/_files\/|(?:docs|static)\.wixstatic\.com\/ugd\/)[^\s"'<>`\\]+/g)) note(m[0].replace(/[),.;]+$/, ""), "", "");
        }
      }
    };
    walk(dir);
  }
}

function magicOk(ext: string, buf: Buffer): boolean {
  if (ext === "pdf") return buf.subarray(0, 5).toString("latin1") === "%PDF-";
  if (["xlsx", "docx", "pptx", "zip"].includes(ext)) return buf[0] === 0x50 && buf[1] === 0x4b;
  if (ext === "xls" || ext === "doc") return buf[0] === 0xd0 && buf[1] === 0xcf;
  return !buf.subarray(0, 200).toString("latin1").toLowerCase().includes("<html");
}

async function download(url: string): Promise<{ status: number; buf: Buffer | null }> {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (library content import)" } });
      if (!r.ok) {
        if (r.status === 404 || r.status === 410) return { status: r.status, buf: null };
        continue;
      }
      return { status: r.status, buf: Buffer.from(await r.arrayBuffer()) };
    } catch {
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  return { status: 0, buf: null };
}

async function main() {
  mkdirSync(FILES, { recursive: true });
  collect();
  const old = (readJson(MANIFEST) as { documents: DocEntry[] } | null)?.documents ?? [];
  const byKey = new Map(old.map((d) => [d.key, d]));
  const docs: DocEntry[] = [];
  const keys = [...found.keys()].sort();
  const usedNames = new Set<string>();
  // titles must be unique: a repeated title gets what the page says about the file (tag or description), then a number
  const titles = new Map<string, string>();
  const seenTitle = new Map<string, number>();
  for (const key of keys) {
    const f = found.get(key)!;
    let t = titleOf(f);
    const n = (seenTitle.get(t.toLowerCase()) ?? 0) + 1;
    seenTitle.set(t.toLowerCase(), n);
    if (n > 1) t = f.extras[0] ? `${t} (${f.extras[0].slice(0, 60)})` : `${t} (${n})`;
    titles.set(key, t);
  }
  let next = 0;
  async function worker() {
    for (;;) {
      const key = keys[next++];
      if (!key) return;
      const f = found.get(key)!;
      const title = titles.get(key)!;
      const ext = (/\.([a-z0-9]{2,5})$/i.exec(key)?.[1] ?? "bin").toLowerCase();
      const prior = byKey.get(key);
      const urls = [...f.urls].sort();
      const pages = [...f.pages].sort();
      if (prior && !refresh && prior.status === "ok" && existsSync(path.join(FILES, prior.file))) {
        docs.push({ ...prior, urls, pages, title: prior.title || title });
        continue;
      }
      // prefer the variant with ?dn= so the site gives the right content type
      const target = urls.find((u) => /[?&]dn=/.test(u)) ?? urls[0];
      const r = await download(target);
      const id = createHash("sha1").update(key).digest("hex").slice(0, 6);
      const file = `${slugify(title) || "document"}-${id}.${ext}`;
      if (!r.buf || !magicOk(ext, r.buf)) {
        docs.push({ key, urls, title, file: "", mime: MIME[ext] ?? "application/octet-stream", size: 0, sha256: "", status: "dead", httpStatus: r.status, pages });
        console.log(`  dead (${r.status}): ${key}`);
        continue;
      }
      writeFileSync(path.join(FILES, file), r.buf);
      docs.push({ key, urls, title, file, mime: MIME[ext] ?? "application/octet-stream", size: r.buf.length, sha256: createHash("sha256").update(r.buf).digest("hex"), status: "ok", httpStatus: r.status, pages });
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  for (const d of docs) {
    if (usedNames.has(d.file) && d.file) throw new Error(`File name clash: ${d.file}`);
    usedNames.add(d.file);
  }
  docs.sort((a, b) => a.title.localeCompare(b.title));
  writeFileSync(MANIFEST, JSON.stringify({ generated: new Date().toISOString().slice(0, 10), documents: docs }, null, 1) + "\n");
  const ok = docs.filter((d) => d.status === "ok");
  console.log(`${docs.length} documents found, ${ok.length} downloaded (${(ok.reduce((s, d) => s + d.size, 0) / 1048576).toFixed(1)} MB), ${docs.length - ok.length} dead.`);
}

if (/fetch-documents\.[cm]?[tj]s$/.test((process.argv[1] ?? "").replace(/\\/g, "/"))) main();
