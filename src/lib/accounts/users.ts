import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Role } from "@/db/schema";
import { audit } from "@/lib/audit";
import { createAuthToken, sendInvite, sendReset } from "@/lib/auth/tokens";
import { destroyUserSessions } from "@/lib/auth/session";
import { appUrl, type Delivery } from "@/lib/mailer";
import type { ActionResult } from "./result";

type Who = { id: string; name: string };
export type UserRow = typeof schema.users.$inferSelect;
/** Audit action names are `<prefix>.invite`, `.disable`, `.enable`, `.reset`, `.resend_invite`. */
export type AuditPrefix = "librarian" | "hod" | "staff";

type Sent = { delivery: Delivery; link: string };

/** Turn a mail delivery into a message for the sender. When nothing was really emailed the link is handed back to be copied. */
export function deliveryMessage(what: "invite" | "reset", user: { name: string; email: string }, d: Sent): ActionResult {
  const noun = what === "invite" ? "invitation" : "password reset link";
  if (d.delivery.ok && d.delivery.via === "smtp") return { ok: `The ${noun} was emailed to ${user.email}.` };
  return {
    ok: `Email is not set up on this server, so nothing was sent to ${user.email}. Copy this link and send it to ${user.name} yourself.`,
    link: d.link,
    linkLabel: what === "invite" ? "Setup link (works once, for 72 hours)" : "Reset link (works once, for 1 hour)",
  };
}

/** The token is made first, so a failed mail still yields a link the sender can pass on. */
async function send(user: { id: string; name: string; email: string }, kind: "invite" | "reset", createdBy: string): Promise<Sent> {
  const raw = await createAuthToken(user.id, kind, createdBy);
  try {
    return await (kind === "invite" ? sendInvite(user, raw) : sendReset(user, raw));
  } catch (e) {
    console.error("mail send failed", e);
    return { delivery: { ok: false, reason: "Sending failed." }, link: `${appUrl()}/${kind === "invite" ? "setup" : "login/reset"}/${raw}` };
  }
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  const db = await getDb();
  const [u] = await db.select().from(schema.users).where(eq(schema.users.email, email.trim().toLowerCase())).limit(1);
  return u ?? null;
}

export async function loadUser(id: string, role?: Role): Promise<UserRow | null> {
  const db = await getDb();
  const [u] = await db
    .select()
    .from(schema.users)
    .where(and(eq(schema.users.id, id), isNull(schema.users.deletedAt), role ? eq(schema.users.role, role) : undefined))
    .limit(1);
  return u ?? null;
}

export const emailInUseMessage = (u: UserRow) =>
  u.deletedAt
    ? "That email belonged to an account that was removed earlier. Please use a different email address."
    : `That email already has a login (${u.name}). Use a different email address.`;

/** New account in the invited state, an invite token and the audit entry. The caller has already checked permission and scope. */
export async function createInvitedUser(opts: {
  actor: Who;
  ip: string | null;
  name: string;
  email: string;
  role: Role;
  departmentId?: string | null;
  prefix: AuditPrefix;
}): Promise<{ user: UserRow; result: ActionResult }> {
  const db = await getDb();
  const [user] = await db
    .insert(schema.users)
    .values({
      name: opts.name,
      email: opts.email.trim().toLowerCase(),
      role: opts.role,
      status: "invited",
      mustChangePassword: true,
      departmentId: opts.role === "hod" ? (opts.departmentId ?? null) : null,
      createdBy: opts.actor.id,
    })
    .returning();
  if (opts.role === "staff" && opts.departmentId) {
    await db.insert(schema.departmentMemberships).values({ userId: user.id, departmentId: opts.departmentId, createdBy: opts.actor.id });
  }
  const sent = await send(user, "invite", opts.actor.id);
  await audit({
    actor: opts.actor,
    action: `${opts.prefix}.invite`,
    targetType: "user",
    targetId: user.id,
    departmentId: opts.departmentId ?? null,
    details: { name: user.name, email: user.email, role: user.role, delivery: sent.delivery.ok ? sent.delivery.via : "link_shown" },
    ip: opts.ip,
  });
  return { user, result: deliveryMessage("invite", user, sent) };
}

type Common = { actor: Who; ip: string | null; user: UserRow; prefix: AuditPrefix; departmentId?: string | null };
const target = (o: Common) => ({
  actor: o.actor,
  targetType: "user",
  targetId: o.user.id,
  departmentId: o.departmentId ?? o.user.departmentId,
  details: { name: o.user.name, email: o.user.email },
  ip: o.ip,
});

/** Disable an account and end its sessions. Never deletes the row. */
export async function disableUser(o: Common & { reason?: string }) {
  const db = await getDb();
  await db.update(schema.users).set({ status: "disabled" }).where(eq(schema.users.id, o.user.id));
  await destroyUserSessions(o.user.id);
  await audit({ ...target(o), action: `${o.prefix}.disable` });
}

/** Re-enable: back to "invited" when the person never chose a password, otherwise "active". */
export async function enableUser(o: Common) {
  const db = await getDb();
  await db
    .update(schema.users)
    .set({ status: o.user.passwordHash ? "active" : "invited", failedLogins: 0, lockedUntil: null })
    .where(eq(schema.users.id, o.user.id));
  await audit({ ...target(o), action: `${o.prefix}.enable` });
}

export async function resendInvite(o: Common): Promise<ActionResult> {
  if (o.user.status === "disabled") return { error: "This account is switched off. Switch it on first." };
  if (o.user.status === "active" && o.user.passwordHash) return { error: "This person has already set a password. Use reset password instead." };
  const sent = await send(o.user, "invite", o.actor.id);
  await audit({ ...target(o), action: `${o.prefix}.resend_invite` });
  return deliveryMessage("invite", o.user, sent);
}

/** Force a password reset: the person must choose a new password; a reset link is sent (or handed back). */
export async function forceReset(o: Common): Promise<ActionResult> {
  if (o.user.status === "disabled") return { error: "This account is switched off. Switch it on first." };
  if (o.user.status === "invited" || !o.user.passwordHash) return resendInvite(o);
  const db = await getDb();
  await db.update(schema.users).set({ mustChangePassword: true, failedLogins: 0, lockedUntil: null }).where(eq(schema.users.id, o.user.id));
  const sent = await send(o.user, "reset", o.actor.id);
  await audit({ ...target(o), action: `${o.prefix}.reset` });
  return deliveryMessage("reset", o.user, sent);
}
