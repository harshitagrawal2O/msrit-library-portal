import "server-only";
import { getActor } from "@/lib/auth/guards";
import { can } from "@/lib/permissions";
import { getRequestById, type RequestFull } from "./queries";

const text = (status: number, msg: string) => new Response(msg, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/**
 * Route handlers for downloads: the signed-in actor must be allowed to view this request (can.viewRequest: the staff
 * owner, the HOD of the department read-only, the librarian only once it is closed). Returns the request or a Response.
 */
export async function authorizeRequestView(requestId: string): Promise<{ full: RequestFull } | Response> {
  const actor = await getActor();
  if (!actor || actor.user.mustChangePassword) return text(401, "Please sign in.");
  const full = await getRequestById(requestId);
  if (!full || !can.viewRequest(actor, { staffId: full.req.staffId, status: full.req.status }, full.dept.id)) return text(403, "You do not have access to this file.");
  return { full };
}
