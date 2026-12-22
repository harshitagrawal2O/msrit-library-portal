import { MAX_CHUNK_BYTES } from "@/lib/classroom/config";
import { authUpload, json } from "@/lib/classroom/upload-http";
import { dropUpload, receivedSizes, uploadStillAllowed, writeChunk } from "@/lib/classroom/uploads";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function status(req: Request, ctx: Ctx, head: boolean) {
  const a = await authUpload(req, (await ctx.params).id, false);
  if (a instanceof Response) return head ? new Response(null, { status: a.status }) : a;
  const sizes = await receivedSizes(a.meta);
  const files = a.meta.files.map((f, i) => ({ index: i, name: f.name, size: f.size, received: sizes[i] }));
  const complete = files.every((f) => f.received === f.size);
  if (head) return new Response(null, { status: 200, headers: { "Cache-Control": "no-store", "X-Upload-Received": sizes.join(","), "X-Upload-Complete": String(complete) } });
  return json({ uploadId: a.meta.id, late: a.meta.isLate, files, complete });
}

/** Resume: how many bytes of each file the server already has. */
export const GET = (req: Request, ctx: Ctx) => status(req, ctx, false);
export const HEAD = (req: Request, ctx: Ctx) => status(req, ctx, true);

/** Append one chunk. ?file=<index>&offset=<bytes already held by the server>. A wrong offset gets 409 with the true one. */
async function chunk(req: Request, ctx: Ctx) {
  const url = new URL(req.url);
  const index = Number(url.searchParams.get("file") ?? "0");
  const offset = Number(url.searchParams.get("offset"));
  const a = await authUpload(req, (await ctx.params).id, true);
  if (a instanceof Response) return a;
  if (!Number.isInteger(index) || index < 0 || index >= a.meta.files.length || !Number.isInteger(offset) || offset < 0) {
    return json({ error: "That chunk was not understood." }, 400);
  }
  const denied = uploadStillAllowed(a.full, a.meta);
  if (denied) {
    await dropUpload(a.meta.id);
    return json({ error: denied }, 403);
  }
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_CHUNK_BYTES) return json({ error: "That chunk is too large." }, 413);
  const data = Buffer.from(await req.arrayBuffer());
  if (!data.length || data.length > MAX_CHUNK_BYTES) return json({ error: "That chunk is empty or too large." }, 413);
  const r = await writeChunk(a.meta, index, offset, data);
  if ("conflict" in r) return json({ error: "Out of step. Continuing from where the server is.", received: r.conflict }, 409);
  if ("tooBig" in r) {
    await dropUpload(a.meta.id); // more bytes than declared: refuse the whole upload and leave nothing behind
    return json({ error: "The file is larger than it said it would be, so the upload was cancelled." }, 413);
  }
  return json({ received: r.received });
}
export const PATCH = chunk;
export const PUT = chunk;

/** Cancel an upload and remove what was received. */
export async function DELETE(req: Request, ctx: Ctx) {
  const a = await authUpload(req, (await ctx.params).id, true);
  if (a instanceof Response) return a;
  await dropUpload(a.meta.id);
  return json({ ok: true });
}
