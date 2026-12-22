"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { ROLE_HOME } from "@/lib/permissions";
import { requestMeta } from "@/lib/request-meta";
import { hashPassword, passwordProblem, verifyPassword } from "./password";
import { createSession, destroySession, destroyUserSessions, getCurrentUser } from "./session";
import { createAuthToken, markTokenUsed, peekAuthToken, sendReset } from "./tokens";

export type FormState = { error?: string; ok?: string; devLink?: string } | undefined;

const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000; // AUTH-6: 5 failed logins lock the account for 15 minutes
// a real hash of a throw-away password, so unknown emails cost the same time as wrong passwords
let dummyHash: Promise<string> | undefined;
const getDummy = () => (dummyHash ??= hashPassword("not-a-real-password-0"));

// same-site paths only; tabs, line breaks and backslashes are refused because browsers strip or rewrite them ("/\t/evil.com" becomes "//evil.com")
// eslint-disable-next-line no-control-regex
const safeNext = (n: unknown) => (typeof n === "string" && n.startsWith("/") && !n.startsWith("//") && !/[\u0000-\u001f\u007f\\]/.test(n) ? n : null);

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const tab = String(form.get("tab") ?? "");
  const next = safeNext(form.get("next"));
  if (!email || !password) return { error: "Enter your email and password." };

  const db = await getDb();
  const meta = await requestMeta();
  const [user] = await db.select().from(schema.users).where(and(eq(schema.users.email, email), isNull(schema.users.deletedAt))).limit(1);
  const generic = { error: "The email or password is not correct." };

  if (!user || !user.passwordHash) {
    await verifyPassword(await getDummy(), password);
    return generic;
  }
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    const mins = Math.max(1, Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000));
    return { error: `Too many failed attempts. Try again in ${mins} minute${mins === 1 ? "" : "s"}, or ask the role above you to reset your password.` };
  }
  const ok = await verifyPassword(user.passwordHash, password);
  if (!ok) {
    // atomic increment: parallel wrong guesses must each count (a read-then-write would let them all see the same old value)
    const [bumped] = await db
      .update(schema.users)
      .set({ failedLogins: sql`${schema.users.failedLogins} + 1` })
      .where(eq(schema.users.id, user.id))
      .returning({ n: schema.users.failedLogins });
    const fails = bumped?.n ?? user.failedLogins + 1;
    if (fails >= MAX_FAILS) {
      await db
        .update(schema.users)
        .set({ failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MS) })
        .where(eq(schema.users.id, user.id));
    }
    if (fails >= MAX_FAILS) await audit({ actor: { id: user.id, name: user.name }, action: "auth.locked", targetType: "user", targetId: user.id, ip: meta.ip });
    return generic;
  }
  if (user.status !== "active") return { error: user.status === "invited" ? "This account has not been set up yet. Use the link in your invite email." : "This account is disabled. Contact the library." };

  // the tab is only a hint; after the password is verified we can say which tab the person should use
  const tabRole = tab === "admin" ? "super_admin" : tab;
  if (tabRole && tabRole !== user.role && ["librarian", "hod", "staff", "super_admin"].includes(tabRole)) {
    const label = { super_admin: "System administrator", librarian: "Librarian", hod: "HOD", staff: "Staff" }[user.role];
    return { error: `This is a ${label} account. Use the ${label} tab to sign in.` };
  }

  await db.update(schema.users).set({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() }).where(eq(schema.users.id, user.id));
  await createSession(user.id, meta);
  await audit({ actor: { id: user.id, name: user.name }, action: "auth.login", targetType: "user", targetId: user.id, departmentId: user.departmentId, ip: meta.ip });
  redirect(user.mustChangePassword ? "/account/password" : (next ?? ROLE_HOME[user.role]));
}

export async function logoutAction(): Promise<void> {
  const user = await getCurrentUser();
  await destroySession();
  if (user) await audit({ actor: { id: user.id, name: user.name }, action: "auth.logout", targetType: "user", targetId: user.id });
  redirect("/");
}

/** AUTH-4: always the same answer, so the form cannot be used to find out who has an account. */
export async function forgotAction(_prev: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const same: FormState = { ok: "If that email belongs to an account, a reset link has been sent. It works for 1 hour." };
  if (!email) return { error: "Enter your email." };
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(and(eq(schema.users.email, email), isNull(schema.users.deletedAt))).limit(1);
  if (!user || user.status !== "active") return same;
  const raw = await createAuthToken(user.id, "reset");
  const sent = await sendReset(user, raw).catch(() => null);
  if (!sent) return same; // a mail failure must not reveal that the account exists
  const { delivery, link } = sent;
  await audit({ actor: { id: user.id, name: user.name }, action: "auth.reset_requested", targetType: "user", targetId: user.id, ip: (await requestMeta()).ip });
  // Outside production, with no SMTP, show the link so the flow can be tested without a mail server.
  if (!delivery.ok || delivery.via === "outbox") return process.env.NODE_ENV !== "production" ? { ...same, devLink: link } : same;
  return same;
}

export async function resetPasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const token = String(form.get("token") ?? "");
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  if (password !== confirm) return { error: "The two passwords do not match." };
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  const found = await peekAuthToken(token, "reset");
  if (!found) return { error: "This link has expired or was already used. Ask for a new one." };
  const db = await getDb();
  await db
    .update(schema.users)
    .set({ passwordHash: await hashPassword(password), mustChangePassword: false, failedLogins: 0, lockedUntil: null })
    .where(eq(schema.users.id, found.user.id));
  await markTokenUsed(found.token.id);
  await destroyUserSessions(found.user.id);
  await audit({ actor: { id: found.user.id, name: found.user.name }, action: "auth.password_reset", targetType: "user", targetId: found.user.id, ip: (await requestMeta()).ip });
  redirect("/login?reset=1");
}

/** AUTH-2: the person opens the one-time invite link and chooses a password; the account becomes active. */
export async function setupAccountAction(_prev: FormState, form: FormData): Promise<FormState> {
  const token = String(form.get("token") ?? "");
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  if (password !== confirm) return { error: "The two passwords do not match." };
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  const found = await peekAuthToken(token, "invite");
  if (!found) return { error: "This invite link has expired or was already used. Ask for a new invite." };
  const db = await getDb();
  await db
    .update(schema.users)
    .set({ passwordHash: await hashPassword(password), status: "active", mustChangePassword: false, failedLogins: 0, lockedUntil: null })
    .where(eq(schema.users.id, found.user.id));
  await markTokenUsed(found.token.id);
  const meta = await requestMeta();
  await createSession(found.user.id, meta);
  await audit({ actor: { id: found.user.id, name: found.user.name }, action: "auth.account_setup", targetType: "user", targetId: found.user.id, departmentId: found.user.departmentId, ip: meta.ip });
  redirect(ROLE_HOME[found.user.role]);
}

/** Signed-in password change; also the forced change after a role above resets the account. */
export async function changePasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const current = String(form.get("current") ?? "");
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  if (password !== confirm) return { error: "The two new passwords do not match." };
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  if (!user.passwordHash || !(await verifyPassword(user.passwordHash, current))) return { error: "Your current password is not correct." };
  if (current === password) return { error: "Choose a password different from the current one." };
  const db = await getDb();
  await db.update(schema.users).set({ passwordHash: await hashPassword(password), mustChangePassword: false }).where(eq(schema.users.id, user.id));
  // a changed password ends every other session (a stolen cookie stops working); this browser gets a fresh one
  await destroyUserSessions(user.id);
  await createSession(user.id, await requestMeta());
  await audit({ actor: { id: user.id, name: user.name }, action: "auth.password_changed", targetType: "user", targetId: user.id, ip: (await requestMeta()).ip });
  redirect(ROLE_HOME[user.role]);
}

/** Student tab on the login page: accept a link or a code and go to the submission page. */
export async function studentLinkAction(_prev: FormState, form: FormData): Promise<FormState> {
  const raw = String(form.get("link") ?? "").trim();
  const m = /(?:\/s\/)?([A-Za-z0-9]{6,12})\/?$/.exec(raw.replace(/[?#].*$/, ""));
  if (!m) return { error: "Paste the submission link or the code your teacher gave you." };
  redirect(`/s/${m[1].toUpperCase()}`);
}
