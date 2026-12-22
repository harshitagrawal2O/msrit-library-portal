import "server-only";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { fileResponse, resolveStored } from "@/lib/storage";

const INLINE_OK = /^(image\/(png|jpe?g|webp|gif)|application\/pdf|video\/mp4)$/;

/** "bytes=0-99", "bytes=500-", "bytes=-200" -> inclusive start/end, or null when it cannot be satisfied. */
export function parseRange(header: string, size: number): { start: number; end: number } | null | "ignore" {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return "ignore"; // multiple ranges or junk: serve the whole file
  const [, a, b] = m;
  if (a === "" && b === "") return "ignore";
  let start: number;
  let end: number;
  if (a === "") {
    const n = Number(b);
    if (n === 0) return null;
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(a);
    end = b === "" ? size - 1 : Math.min(Number(b), size - 1);
  }
  if (!Number.isFinite(start) || start >= size || start > end) return null;
  return { start, end };
}

/**
 * Send a stored file. Plain requests go through fileResponse (safe headers). Video and any request with a Range header
 * are streamed in slices (206) so browsers can seek and resume. Same safe headers as fileResponse.
 */
export async function sendStored(req: Request, opts: { storedPath: string; mimeType: string; downloadName: string; allowInline: boolean; cache?: string }): Promise<Response> {
  const range = req.headers.get("range");
  const isVideo = opts.mimeType.startsWith("video/");
  if (!range && !isVideo) return fileResponse(opts);
  const abs = resolveStored(opts.storedPath);
  const size = (await stat(abs)).size;
  const parsed = range ? parseRange(range, size) : "ignore";
  const inline = opts.allowInline && INLINE_OK.test(opts.mimeType);
  const safeName = opts.downloadName.replace(/[^\x20-\x7e]+|["\\/]+/g, "_"); // printable ASCII only; the full name goes in filename*
  const base: Record<string, string> = {
    "Content-Type": opts.mimeType,
    "Accept-Ranges": "bytes",
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(opts.downloadName)}`,
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox; default-src 'none'",
    "Cache-Control": opts.cache ?? "private, no-store",
  };
  if (parsed === null) return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${size}` } });
  const { start, end } = parsed === "ignore" ? { start: 0, end: size - 1 } : parsed;
  const body = Readable.toWeb(createReadStream(abs, { start, end })) as unknown as ReadableStream;
  return new Response(req.method === "HEAD" ? null : body, {
    status: parsed === "ignore" ? 200 : 206,
    headers: {
      ...base,
      "Content-Length": String(end - start + 1),
      ...(parsed === "ignore" ? {} : { "Content-Range": `bytes ${start}-${end}/${size}` }),
    },
  });
}
