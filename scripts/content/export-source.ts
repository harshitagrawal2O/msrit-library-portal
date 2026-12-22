/**
 * One-off helper: snapshot the content of the rebuilt public site (D:/New folder/msrit-library) into
 * scripts/content/library-content.json and copy the images it uses into scripts/content/media/.
 * The portal import (scripts/seed-library-content.ts) reads only those two, so it does not need the other repo.
 *
 *   npx tsx scripts/content/export-source.ts [path-to-msrit-library]
 */
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SRC = path.resolve(process.argv[2] ?? "D:/New folder/msrit-library");
const OUT = path.resolve(import.meta.dirname ?? __dirname);
const load = (p: string) => import(pathToFileURL(path.join(SRC, "src/content", p)).href);

async function main() {
  const { pages, sectionLabels } = await load("pages/index.ts");
  const team = await load("team.ts");
  const site = await load("site.ts");
  const rules = await load("rules.ts");
  const { nav, utilityLinks } = await load("nav.ts");
  const { buildResourceIndex } = await load("resource-index.ts");
  const publications = (await load("publications.json")).default;
  const manifest = (await load("media-manifest.json")).default as Record<string, [number, number, string]>;

  const data = {
    pages,
    sectionLabels,
    team: { leadership: team.leadership, professional: team.professional, semiProfessional: team.semiProfessional, supporting: team.supporting, messages: team.messages },
    site: { site: { email: site.site.email, address: site.site.address, buildingPhoto: site.site.buildingPhoto, founded: site.site.founded }, external: { ...site.external, opacSearch: undefined }, hours: { regular: site.hours.regular.rows && { label: site.hours.regular.label, rows: site.hours.regular.rows }, exam: site.hours.exam, circulation: site.hours.circulation }, libraries: site.libraries, totals: site.totals },
    rules: rules.rules,
    privileges: rules.privileges,
    nav,
    utilityLinks,
    resources: buildResourceIndex(),
    publications,
    manifest,
  };
  writeFileSync(path.join(OUT, "library-content.json"), JSON.stringify(data, null, 1) + "\n");

  // every media id mentioned anywhere in the exported data
  const text = JSON.stringify({ ...data, manifest: undefined });
  const ids = [...new Set(text.match(/\b[0-9a-f]{6}_[0-9a-f]{32}\b/g) ?? [])];
  const mediaDir = path.join(OUT, "media");
  mkdirSync(mediaDir, { recursive: true });
  const missing: string[] = [];
  for (const id of ids) {
    const ext = manifest[id]?.[2] ?? "webp";
    const from = path.join(SRC, "public/media", `${id}.${ext}`);
    if (!existsSync(from)) missing.push(id);
    else cpSync(from, path.join(mediaDir, `${id}.${ext}`));
  }
  console.log(`pages ${pages.length}, resources ${data.resources.length}, publications ${publications.length}, media ids ${ids.length}, copied ${readdirSync(mediaDir).length}, missing ${missing.length}`);
  if (missing.length) console.log("missing:", missing.join(", "));
}
main();
