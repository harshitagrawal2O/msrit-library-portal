/**
 * One-off helper: the live Wix site has pictures the exported content (library-content.json) does not know about
 * (new logos added since the export). This downloads every static.wixstatic.com picture that appears in
 * scripts/content/live-snapshot.json but is missing from library-content.json's manifest, converts it to WebP (or keeps a
 * GIF) no wider than 1600 px, saves it in scripts/content/media/ and records it in scripts/content/live-media.json
 * (id -> [width, height, extension]), which the importer merges into its image manifest.
 *
 *   npx tsx scripts/content/fetch-live-images.ts
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const HERE = import.meta.dirname ?? __dirname;
const MEDIA = path.join(HERE, "media");
const OUT = path.join(HERE, "live-media.json");

async function main() {
  const c = JSON.parse(readFileSync(path.join(HERE, "library-content.json"), "utf8")) as { manifest: Record<string, [number, number, string]> };
  const snap = JSON.parse(readFileSync(path.join(HERE, "live-snapshot.json"), "utf8")) as { pages: { slug: string; images: { src: string }[] }[] };
  const have: Record<string, [number, number, string]> = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : {};
  mkdirSync(MEDIA, { recursive: true });
  const want = new Map<string, string>();
  for (const p of snap.pages)
    for (const i of p.images) {
      const m = /^https:\/\/static\.wixstatic\.com\/media\/([0-9a-z]+_[0-9a-z]+?)(?:~mv2)?\.(png|jpe?g|webp|gif)$/i.exec(i.src.trim());
      if (m && !c.manifest[m[1]] && !have[m[1]]) want.set(m[1], i.src.trim());
    }
  let n = 0;
  for (const [id, src] of want) {
    const r = await fetch(src, { headers: { "User-Agent": "Mozilla/5.0 (library content import)" } });
    if (!r.ok) {
      console.log(`  skipped (${r.status}): ${src}`);
      continue;
    }
    const buf = Buffer.from(await r.arrayBuffer());
    const gif = /\.gif$/i.test(src);
    const meta = await sharp(buf).metadata();
    if (gif) {
      writeFileSync(path.join(MEDIA, `${id}.gif`), buf);
      have[id] = [meta.width ?? 0, meta.pageHeight ?? meta.height ?? 0, "gif"];
    } else {
      const out = await sharp(buf).rotate().resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
      writeFileSync(path.join(MEDIA, `${id}.webp`), out.data);
      have[id] = [out.info.width, out.info.height, "webp"];
    }
    n++;
  }
  writeFileSync(OUT, JSON.stringify(have, null, 1) + "\n");
  console.log(`${want.size} pictures missing from the export, ${n} downloaded, ${Object.keys(have).length} recorded in live-media.json`);
}

main();
