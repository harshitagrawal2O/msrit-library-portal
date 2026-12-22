import { z } from "zod";
import { clientKey, count, record } from "@/lib/rate-limit";
import { sameOrigin } from "@/lib/request-meta";
import { vtuLogin } from "@/lib/vtu/client";
import { setVtuSession } from "@/lib/vtu/session";

export const dynamic = "force-dynamic";

const WINDOW = 15 * 60_000;
const MAX_FAILURES = 5;
const body = z.object({ username: z.string().trim().min(3).max(200), password: z.string().min(1).max(200) });
const json = (data: unknown, status = 200, headers?: Record<string, string>) => Response.json(data, { status, headers: { "cache-control": "no-store", ...headers } });

/** Signs the reader in to VTU. The password is used for this one upstream request and is never stored, logged or echoed. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ ok: false, error: "Request refused." }, 403);
  const key = `vtu-login:${clientKey(req.headers)}`;
  if (count(key, WINDOW) >= MAX_FAILURES) return json({ ok: false, error: "Too many failed sign-ins. Please wait 15 minutes and try again." }, 429, { "retry-after": "900" });

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ ok: false, error: "Enter your VTU e-mail and password." }, 400);

  const r = await vtuLogin(parsed.data.username, parsed.data.password);
  if (!r.ok) {
    if (r.reason === "invalid") {
      record(key, WINDOW);
      return json({ ok: false, error: "VTU did not accept that e-mail and password." }, 401);
    }
    return json({ ok: false, error: "The VTU remote access service is not reachable right now. Try again later." }, 502);
  }
  await setVtuSession(r.name, r.cookies);
  return json({ ok: true, name: r.name });
}
