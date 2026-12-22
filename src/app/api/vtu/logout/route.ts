import { sameOrigin } from "@/lib/request-meta";
import { clearVtuSession } from "@/lib/vtu/session";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ ok: false }, { status: 403 });
  await clearVtuSession();
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
}
