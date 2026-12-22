import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getActor } from "@/lib/auth/guards";
import { can, inDept } from "@/lib/permissions";
import { fileResponse } from "@/lib/storage";
import { ipInCidrs } from "@/lib/accounts/network";
import { isUuid } from "@/lib/accounts/result";
import { metaFrom } from "@/lib/request-meta";
import { getSetting } from "@/lib/settings";

const notFound = () => new Response("Not found", { status: 404 });

/**
 * Download of a department resource. Visibility is enforced here on the server:
 *  - everyone: anybody.
 *  - campus: a request from the campus network (setting campus.cidrs) or any signed-in user.
 *  - staff: a signed-in staff member of that department (the department's HOD and the librarian always may).
 * `?v=<media id>` fetches an earlier version listed in previous_files, for people who manage the department only.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return notFound();
  const db = await getDb();
  const [row] = await db
    .select({ resource: schema.resources, dept: schema.departments })
    .from(schema.resources)
    .innerJoin(schema.departments, eq(schema.departments.id, schema.resources.departmentId))
    .where(eq(schema.resources.id, id))
    .limit(1);
  if (!row || row.resource.deletedAt) return notFound();
  const { resource, dept } = row;

  const actor = await getActor();
  const manages = !!actor && !actor.user.mustChangePassword && can.manageResources(actor, dept.id);

  if (!manages) {
    if (dept.status === "archived") return notFound(); // archived departments are hidden; their files are kept for the librarian
    if (resource.visibility !== "everyone") {
      const signedIn = !!actor && !actor.user.mustChangePassword;
      if (resource.visibility === "campus") {
        const cidrs = await getSetting("campus.cidrs");
        const onCampus = cidrs.length > 0 && ipInCidrs(metaFrom(new Headers(req.headers)).ip, cidrs);
        if (!onCampus && !signedIn) return loginOr403(req, false);
      } else {
        if (!signedIn) return loginOr403(req, false);
        if (!(actor!.role === "staff" && inDept(actor!, dept.id))) return loginOr403(req, true);
      }
    }
  }

  const url = new URL(req.url);
  let mediaId = resource.mediaFileId;
  const v = url.searchParams.get("v");
  if (v) {
    if (!manages || !isUuid(v)) return new Response("Forbidden", { status: 403 });
    const previous = Array.isArray(resource.previousFiles) ? (resource.previousFiles as { mediaFileId?: string }[]) : [];
    if (!previous.some((p) => p.mediaFileId === v)) return notFound();
    mediaId = v;
  }
  const [media] = await db
    .select()
    .from(schema.mediaFiles)
    .where(and(eq(schema.mediaFiles.id, mediaId), eq(schema.mediaFiles.departmentId, dept.id)))
    .limit(1);
  if (!media || media.deletedAt) return notFound();
  try {
    return await fileResponse({ storedPath: media.storedPath, mimeType: media.mimeType, downloadName: media.originalName, allowInline: true });
  } catch {
    return new Response("The file is missing from the server. Please tell the library.", { status: 410 });
  }
}

/** Not signed in: send the browser to the login page and come back. Signed in but not allowed: a plain 403. */
function loginOr403(req: Request, signedIn: boolean) {
  if (signedIn) return new Response("You do not have access to this file.", { status: 403 });
  const u = new URL(req.url);
  return new Response(null, { status: 303, headers: { Location: `/login?next=${encodeURIComponent(u.pathname)}` } });
}
