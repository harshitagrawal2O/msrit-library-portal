import { getActor } from "@/lib/auth/guards";
import { ingestSiteMedia } from "@/lib/cms/media";
import { isLibrarian } from "@/lib/permissions";
import { metaFrom, sameOrigin } from "@/lib/request-meta";
import { getSetting } from "@/lib/settings";

export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Upload one file into the site media library. Librarians upload site-wide; a HOD's uploads belong to their department. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ ok: false, error: "This request came from another website and was refused." }, 403);
  const actor = await getActor();
  if (!actor) return json({ ok: false, error: "Your session has ended. Sign in again, then retry." }, 401);
  if (actor.user.mustChangePassword) return json({ ok: false, error: "Change your password first." }, 403);
  const librarian = isLibrarian(actor);
  if (!librarian && !(actor.role === "hod" && actor.departmentIds.length)) return json({ ok: false, error: "Your account cannot upload site media." }, 403);

  const maxMb = await getSetting("upload.maxMb");
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > (maxMb + 2) * 1024 * 1024) return json({ ok: false, error: `The file is larger than ${maxMb} MB.` }, 413);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return json({ ok: false, error: "The upload could not be read. Try again." }, 400);
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return json({ ok: false, error: "Choose a file to upload." }, 400);

  const result = await ingestSiteMedia({
    actor,
    departmentId: librarian ? null : actor.departmentIds[0],
    file,
    alt: String(form.get("alt") ?? ""),
    decorative: form.get("decorative") === "1",
    ip: metaFrom(req.headers).ip,
    userAgent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
  });
  return json(result, result.ok ? 200 : 400);
}
