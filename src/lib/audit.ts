import "server-only";
import { getDb, schema } from "@/db";
import type { Actor } from "@/lib/permissions";

type Who = Pick<Actor, "id" | "name"> | { id?: null; name: string };

/**
 * Append one row to the audit log. Never throws into the caller's flow: a failed audit write is logged to the server console
 * (a monitoring alert should watch for it) but does not undo the user's action.
 * actor: a signed-in user, or `{ name: "1MS23CI040" }` for a student upload.
 */
export async function audit(opts: {
  actor: Who;
  action: string; // dot-separated, e.g. "page.publish", "user.disable", "submission.upload"
  targetType?: string;
  targetId?: string;
  departmentId?: string | null;
  details?: Record<string, unknown>;
  ip?: string | null;
}): Promise<void> {
  try {
    const db = await getDb();
    await db.insert(schema.auditLog).values({
      actorUserId: opts.actor.id ?? null,
      actorLabel: opts.actor.name,
      action: opts.action,
      targetType: opts.targetType,
      targetId: opts.targetId,
      departmentId: opts.departmentId ?? null,
      details: opts.details ?? {},
      ip: opts.ip ?? null,
    });
  } catch (e) {
    console.error("AUDIT WRITE FAILED", opts.action, e);
  }
}
