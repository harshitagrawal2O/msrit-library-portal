/** Apply SQL migrations. With DATABASE_URL: to PostgreSQL. Without: to the local PGlite folder. */
import path from "node:path";
import { getDb } from "../src/db";

async function main() {
  const folder = path.join(process.cwd(), "drizzle");
  if (process.env.DATABASE_URL) {
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    const db = await getDb();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await migrate(db as any, { migrationsFolder: folder });
    console.log("Migrations applied to PostgreSQL.");
  } else {
    await getDb(); // PGlite migrates itself on first use
    console.log("Migrations applied to local PGlite (.data/pglite).");
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
