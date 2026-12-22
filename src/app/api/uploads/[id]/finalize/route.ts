import { metaFrom } from "@/lib/request-meta";
import { withLock } from "@/lib/classroom/commit";
import { authUpload, json } from "@/lib/classroom/upload-http";
import { finalizeUpload, readDone } from "@/lib/classroom/uploads";

export const dynamic = "force-dynamic";

/** All bytes are in: check types, scan, move into place as the next version, and return the receipt. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await authUpload(req, (await ctx.params).id, true);
  if (a instanceof Response) return a;
  const reqMeta = metaFrom(req.headers);
  return withLock(`finalize:${a.meta.id}`, async () => {
    const done = await readDone(a.meta.id); // a retried finalize (the first answer was lost) gets the same receipt
    if (done) return json(done);
    const r = await finalizeUpload({ full: a.full, meta: a.meta, reqMeta });
    if (!r.ok) return json({ error: r.error, restart: !!r.remove }, r.status);
    const c = r.committed;
    return json({
      ok: true,
      receiptCode: c.receiptCode,
      version: c.version,
      late: r.late,
      receivedAt: c.receivedAt.toISOString(),
      files: c.files.map((f) => ({ name: f.name, sizeBytes: f.sizeBytes })),
    });
  });
}
