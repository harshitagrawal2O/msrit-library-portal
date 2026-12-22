"use server";

import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { getDb, schema } from "@/db";
import { createSession } from "@/lib/auth/session";
import { ROLE_HOME } from "@/lib/permissions";
import { requestMeta } from "@/lib/request-meta";
import { demoEnabled } from "./enabled";


export async function demoLoginAction(form: FormData) {
  if (!demoEnabled()) notFound();
  const email = String(form.get("email") ?? "").toLowerCase();
  if (!email.endsWith("@demo.test")) notFound();
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
  if (!user || user.status !== "active") notFound();
  await createSession(user.id, await requestMeta());
  redirect(ROLE_HOME[user.role]);
}
