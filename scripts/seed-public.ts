/**
 * Production / staging content: the real departments plus the public website (home settings, ~75 pages, documents, news),
 * without any demo accounts, subjects, material or classroom data. Idempotent: pages a librarian has already published are left alone.
 * Run after `npm run db:migrate` and `npm run admin:create`:  npm run db:seed-public
 */
import { getDb, schema } from "../src/db";

const DEPTS = [
  { name: "Computer Science and Engineering", code: "CSE", slug: "cse" },
  { name: "Information Science and Engineering", code: "ISE", slug: "ise" },
  { name: "Artificial Intelligence and Machine Learning", code: "AIML", slug: "aiml" },
  { name: "Computer Science and Engineering (AI and Data Science)", code: "CI", slug: "ci" },
  { name: "Electronics and Communication Engineering", code: "ECE", slug: "ece" },
  { name: "Mechanical Engineering", code: "ME", slug: "me" },
];

async function main() {
  const db = await getDb();
  for (const d of DEPTS) await db.insert(schema.departments).values(d).onConflictDoNothing();
  for (const f of ["./seed-site", "./seed-library-content"]) {
    const mod = await import(f);
    await mod.default?.();
  }
  console.log("Public site content loaded. No demo accounts were created.");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
