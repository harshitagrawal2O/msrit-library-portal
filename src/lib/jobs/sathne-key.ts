import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { appUrl, sendMail } from "@/lib/mailer";
import { getKeyStatus } from "@/lib/sathne/key";
import { getSetting, setSetting } from "@/lib/settings";

/**
 * Weekly rotation reminder for the Sathne Groq key. Sent to the active librarian account(s) when the key is DUE, and once
 * more if it becomes OVERDUE. Idempotent: the last reminded state is stored with the key's set-at date, so running the
 * worker every few minutes sends at most one mail per state per key.
 */
export async function sendKeyRotationReminder(now = Date.now()): Promise<number> {
  const s = await getKeyStatus(now);
  if (s.source !== "stored" || (s.state !== "due" && s.state !== "overdue")) return 0;
  const marker = `${s.state}@${s.setAt}`;
  if ((await getSetting("sathne.rotation_reminded_at")) === marker) return 0;

  const db = await getDb();
  let people = await db
    .select({ email: schema.users.email, name: schema.users.name })
    .from(schema.users)
    .where(and(eq(schema.users.role, "librarian"), eq(schema.users.status, "active"), isNull(schema.users.deletedAt)));
  if (!people.length) {
    people = await db
      .select({ email: schema.users.email, name: schema.users.name })
      .from(schema.users)
      .where(and(eq(schema.users.role, "super_admin"), eq(schema.users.status, "active"), isNull(schema.users.deletedAt)));
  }
  let sent = 0;
  for (const u of people) {
    const res = await sendMail({
      to: u.email,
      subject: s.state === "overdue" ? "Sathne assistant key is overdue for replacement" : "Sathne assistant key is due for replacement",
      text: [
        `Hello ${u.name},`,
        "",
        `The Groq key that powers Sathne, the library assistant, was last replaced ${s.daysSince} days ago (it should be replaced every ${s.rotationDays} days).`,
        "",
        "1. Create a new key at console.groq.com.",
        `2. Paste it here and press Test and replace key: ${appUrl()}/dashboard/librarian/sathne`,
        "3. Delete the old key at console.groq.com.",
      ].join("\n"),
    }).catch(() => null);
    if (res?.ok) sent++;
  }
  if (sent > 0) await setSetting("sathne.rotation_reminded_at", marker);
  return sent;
}
