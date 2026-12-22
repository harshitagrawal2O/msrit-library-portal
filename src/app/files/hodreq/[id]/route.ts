import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getActor } from "@/lib/auth/guards";
import { can, inDept, isLibrarian } from "@/lib/permissions";
import { fileResponse } from "@/lib/storage";
import { isUuid } from "@/lib/accounts/result";

/**
 * Download of one attachment of a request to the librarian. `id` is the media file id. Allowed: the librarian and super
 * admin (inbox), and the HOD of the department that sent the request. Always sent as an attachment.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const actor = await getActor();
  if (!actor || actor.user.mustChangePassword) return new Response("Please sign in.", { status: 401 });
  if (!isUuid(id)) return new Response("Not found", { status: 404 });
  const db = await getDb();
  const [req] = await db
    .select()
    .from(schema.hodRequests)
    .where(and(isNull(schema.hodRequests.deletedAt), sql`${schema.hodRequests.attachments} @> ${JSON.stringify([id])}::jsonb`))
    .limit(1);
  if (!req) return new Response("Not found", { status: 404 });
  const allowed = (isLibrarian(actor) && can.manageHodRequests(actor)) || (actor.role === "hod" && inDept(actor, req.departmentId));
  if (!allowed) return new Response("Forbidden", { status: 403 });
  const [media] = await db.select().from(schema.mediaFiles).where(eq(schema.mediaFiles.id, id)).limit(1);
  if (!media || media.deletedAt || media.kind !== "hod_request") return new Response("Not found", { status: 404 });
  try {
    return await fileResponse({ storedPath: media.storedPath, mimeType: media.mimeType, downloadName: media.originalName, allowInline: false });
  } catch {
    return new Response("The file is missing from the server. Please tell the library.", { status: 410 });
  }
}
