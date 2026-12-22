/**
 * One-off helper: reads the live Wix site (https://www.msritlibrary.org) and writes scripts/content/live-snapshot.json:
 * for every page in its sitemap the server-rendered text lines, links and image addresses. docs/CONTENT_COVERAGE.md and
 * scripts/content/coverage.ts compare the portal against this file, and scripts/content/fetch-documents.ts reads the file
 * links from it, so neither needs the network.
 *
 *   npx tsx scripts/content/snapshot-live.ts                 (fetches every page, about 1 minute)
 *   npx tsx scripts/content/snapshot-live.ts <folder>        (reads <slug>.html files saved earlier instead of fetching)
 *
 * Wix renders most text on the server, but a few pages draw their text in the browser or in embeds; those come out empty
 * here and are listed as such in the coverage report.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import * as cheerio from "cheerio";

const ORIGIN = "https://www.msritlibrary.org";
const OUT = path.join(import.meta.dirname ?? __dirname, "live-snapshot.json");
const cached = process.argv[2];

export type LivePage = {
  slug: string;
  url: string;
  lastmod: string;
  title: string;
  lines: { tag: string; text: string }[];
  links: { text: string; href: string }[];
  images: { src: string; alt: string }[];
};

const clean = (s: string) => s.replace(/\u200b/g, "").replace(/\s+/g, " ").trim();

async function get(url: string): Promise<string> {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (library content check)" } });
      if (r.ok) return await r.text();
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Could not fetch ${url}`);
}

function extract(slug: string, url: string, lastmod: string, html: string): LivePage {
  const $ = cheerio.load(html);
  $("script,style,noscript").remove();
  const title = clean($("title").text());
  const root = $("#PAGES_CONTAINER");
  const lines: LivePage["lines"] = [];
  const seen = new Set<string>();
  root.find("h1,h2,h3,h4,h5,h6,p,li,td,th").each((_, el) => {
    const text = clean($(el).text());
    const tag = (el as { tagName?: string }).tagName ?? "p";
    if (text && !seen.has(tag + text)) {
      seen.add(tag + text);
      lines.push({ tag, text });
    }
  });
  const links: LivePage["links"] = [];
  const seenL = new Set<string>();
  root.find("a[href]").each((_, el) => {
    const href = $(el).attr("href") ?? "";
    const text = clean($(el).text()) || ($(el).attr("aria-label") ?? "");
    if (href && !seenL.has(href + text)) {
      seenL.add(href + text);
      links.push({ text, href });
    }
  });
  const images: LivePage["images"] = [];
  const seenI = new Set<string>();
  root.find("img[src]").each((_, el) => {
    const src = ($(el).attr("src") ?? "").replace(/\/v1\/.*$/, "");
    if (src && !seenI.has(src)) {
      seenI.add(src);
      images.push({ src, alt: clean($(el).attr("alt") ?? "") });
    }
  });
  return { slug, url, lastmod, title, lines, links, images };
}

async function main() {
  const index = await get(`${ORIGIN}/pages-sitemap.xml`);
  const entries = [...index.matchAll(/<url>\s*<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]*)<\/lastmod>)?/g)].map((m) => ({ url: m[1], lastmod: m[2] ?? "" }));
  if (!entries.some((e) => e.url.replace(/\/$/, "") === ORIGIN)) entries.unshift({ url: ORIGIN + "/", lastmod: "" });
  const pages: LivePage[] = [];
  let next = 0;
  async function worker() {
    for (;;) {
      const e = entries[next++];
      if (!e) return;
      const slug = e.url.replace(ORIGIN, "").replace(/^\/+|\/+$/g, "") || "home";
      const file = cached ? path.join(cached, `${slug}.html`) : "";
      const html = file && existsSync(file) ? readFileSync(file, "utf8") : await get(e.url);
      pages.push(extract(slug, e.url, e.lastmod, html));
    }
  }
  await Promise.all(Array.from({ length: cached ? 1 : 4 }, worker));
  pages.sort((a, b) => a.slug.localeCompare(b.slug));
  writeFileSync(OUT, JSON.stringify({ origin: ORIGIN, pages }, null, 1) + "\n");
  console.log(`${pages.length} pages written to ${OUT}`);
}

main();
