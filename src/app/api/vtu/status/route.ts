import { PUBLISHERS } from "@/lib/vtu/parse";
import { getVtuSession } from "@/lib/vtu/session";

export const dynamic = "force-dynamic";

/** Whether this browser has a VTU sign-in, and the greeting name. Never returns cookies or tokens. */
export async function GET() {
  const s = await getVtuSession();
  return Response.json(
    { signedIn: !!s, name: s?.name ?? null, expiresAt: s ? new Date(s.exp).toISOString() : null, publishers: PUBLISHERS },
    { headers: { "cache-control": "no-store" } },
  );
}
