import "server-only";
import fs from "node:fs";
import path from "node:path";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * One Drizzle handle for the whole app.
 *  - DATABASE_URL set (production, Docker Compose): PostgreSQL through postgres-js. Run `npm run db:migrate` first.
 *  - DATABASE_URL not set (local development): PostgreSQL running in-process (PGlite) in .data/pglite, migrated on first use.
 *    Only one process can open that folder at a time, so stop `next dev` before running db scripts.
 */
export type Db = ReturnType<typeof drizzlePglite<typeof schema>>;

const g = globalThis as unknown as { __libDb?: Promise<Db> };

async function create(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const client = postgres(url, { max: 10 });
    return drizzlePostgres(client, { schema }) as unknown as Db;
  }
  const dir = process.env.PGLITE_DIR ?? path.join(process.cwd(), ".data", "pglite");
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  const db = drizzlePglite(dir, { schema });
  await migratePglite(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  return db;
}

/** Await this once per request/action: `const db = await getDb();` */
export function getDb(): Promise<Db> {
  return (g.__libDb ??= create());
}

export { schema };
