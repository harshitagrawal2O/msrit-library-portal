/**
 * Create the first super admin (there is no sign-up page).
 *   ADMIN_EMAIL=you@college.edu ADMIN_NAME="Name" ADMIN_PASSWORD='...' npm run admin:create
 * Without ADMIN_PASSWORD an invite link is created and printed instead.
 */
import { eq } from "drizzle-orm";
import { getDb, schema } from "../src/db";
import { hashPassword, passwordProblem } from "../src/lib/auth/password";
import { createAuthToken, sendInvite } from "../src/lib/auth/tokens";

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const name = process.env.ADMIN_NAME?.trim() || "System administrator";
  const password = process.env.ADMIN_PASSWORD;
  if (!email) throw new Error("Set ADMIN_EMAIL.");
  const db = await getDb();
  const [existing] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
  if (existing) throw new Error(`${email} already exists (${existing.role}).`);
  if (password) {
    const problem = passwordProblem(password);
    if (problem) throw new Error(problem);
    await db.insert(schema.users).values({
      name, email, role: "super_admin", status: "active", mustChangePassword: false, passwordHash: await hashPassword(password),
    });
    console.log(`Super admin ${email} created. Sign in at /login?as=admin`);
  } else {
    const [u] = await db.insert(schema.users).values({ name, email, role: "super_admin", status: "invited" }).returning();
    const { link } = await sendInvite(u, await createAuthToken(u.id, "invite"));
    console.log(`Super admin ${email} invited. Setup link (valid 72 hours): ${link}`);
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
