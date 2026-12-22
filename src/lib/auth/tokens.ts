import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { appUrl, sendMail, type Delivery } from "@/lib/mailer";
import { sha256 } from "./session";

const TTL_MS = { invite: 72 * 60 * 60 * 1000, reset: 60 * 60 * 1000 } as const; // invite valid 72 hours (AUTH-2)

/** Create a one-time token. Earlier unused tokens of the same type for the user stop working. Returns the raw token (only its hash is stored). */
export async function createAuthToken(userId: string, type: "invite" | "reset", createdBy?: string): Promise<string> {
  const db = await getDb();
  await db
    .update(schema.authTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(schema.authTokens.userId, userId), eq(schema.authTokens.type, type), isNull(schema.authTokens.usedAt)));
  const raw = randomBytes(32).toString("base64url");
  await db.insert(schema.authTokens).values({
    userId,
    type,
    tokenHash: sha256(raw),
    expiresAt: new Date(Date.now() + TTL_MS[type]),
    createdBy,
  });
  return raw;
}

/** Look up a token without using it. */
export async function peekAuthToken(raw: string, type: "invite" | "reset") {
  const db = await getDb();
  const [row] = await db
    .select({ token: schema.authTokens, user: schema.users })
    .from(schema.authTokens)
    .innerJoin(schema.users, eq(schema.users.id, schema.authTokens.userId))
    .where(and(eq(schema.authTokens.tokenHash, sha256(raw)), eq(schema.authTokens.type, type)))
    .limit(1);
  if (!row || row.token.usedAt || row.token.expiresAt.getTime() < Date.now() || row.user.deletedAt || row.user.status === "disabled") return null;
  return row;
}

export async function markTokenUsed(tokenId: string): Promise<void> {
  const db = await getDb();
  await db.update(schema.authTokens).set({ usedAt: new Date() }).where(eq(schema.authTokens.id, tokenId));
}

/** Email the invite link. If email is not configured the caller gets the link back to show to the inviter. */
export async function sendInvite(user: { name: string; email: string }, rawToken: string): Promise<{ delivery: Delivery; link: string }> {
  const link = `${appUrl()}/setup/${rawToken}`;
  const delivery = await sendMail({
    to: user.email,
    subject: "Your MSRIT Library account",
    text: `Hello ${user.name},\n\nAn account was created for you on the MSRIT Library website.\nSet your password here (the link works for 72 hours, once):\n\n${link}\n\nIf you did not expect this, ignore this email.`,
  });
  return { delivery, link };
}

export async function sendReset(user: { name: string; email: string }, rawToken: string): Promise<{ delivery: Delivery; link: string }> {
  const link = `${appUrl()}/login/reset/${rawToken}`;
  const delivery = await sendMail({
    to: user.email,
    subject: "Reset your MSRIT Library password",
    text: `Hello ${user.name},\n\nUse this link to choose a new password (valid for 1 hour, once):\n\n${link}\n\nIf you did not ask for this, ignore this email; your password is unchanged.`,
  });
  return { delivery, link };
}
