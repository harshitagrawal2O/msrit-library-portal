import { z } from "zod";
import { clientKey, take } from "@/lib/rate-limit";
import { sameOrigin } from "@/lib/request-meta";
import { SessionExpired, validPublisherIds, vtuFederatedSearch } from "@/lib/vtu/client";
import { getVtuSession } from "@/lib/vtu/session";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const body = z.object({
  q: z.string().trim().min(2).max(200),
  publishers: z.array(z.string()).max(20).optional(),
  page: z.number().int().min(1).max(50).default(1),
});

/**
 * Federated search over the VTU publishers. Answers as newline-delimited JSON so counts show at once and each publisher
 * appears when it finishes: {"type":"counts",...}, then {"type":"publisher",...} per publisher, then {"type":"done"}.
 * A gone session ends the stream with {"type":"expired"}.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "Request refused." }, { status: 403 });
  const limit = take(`vtu-search:${clientKey(req.headers)}`, 20, 60_000);
  if (!limit.ok) return Response.json({ error: "Too many searches. Please wait a minute." }, { status: 429, headers: { "retry-after": String(limit.retryAfter) } });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Type at least two letters to search." }, { status: 400 });

  const session = await getVtuSession();
  if (!session) return Response.json({ error: "Sign in to VTU first.", expired: true }, { status: 401 });

  const { q, page } = parsed.data;
  const ids = validPublisherIds(parsed.data.publishers);
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: unknown) => controller.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        await vtuFederatedSearch(session.cookies, q, ids, page, (e) => send(e));
        send({ type: "done" });
      } catch (e) {
        if (e instanceof SessionExpired) {
          send({ type: "expired" });
        } else {
          send({ type: "error", error: "The search could not be completed. Please try again." });
        }
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}

