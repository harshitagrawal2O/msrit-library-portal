import "server-only";
import net from "node:net";
import { createReadStream } from "node:fs";

export type ScanResult = { ok: true; skipped?: boolean } | { ok: false; reason: string };

/**
 * ClamAV scan through clamd's INSTREAM command (PRD: every upload is scanned before it is saved).
 *  - CLAMAV_HOST (and optional CLAMAV_PORT, default 3310) set: the file is streamed to clamd. Infected or error => rejected.
 *  - Not set and NODE_ENV=production: FAIL CLOSED (rejected) unless CLAMAV_DISABLED=1, so a missing scanner is never silent.
 *  - Not set in development: skipped.
 */
export async function scanFile(abs: string): Promise<ScanResult> {
  const host = process.env.CLAMAV_HOST;
  if (!host) {
    if (process.env.NODE_ENV === "production" && process.env.CLAMAV_DISABLED !== "1") {
      return { ok: false, reason: "The virus scanner is not available, so uploads are paused. Please tell the library." };
    }
    return { ok: true, skipped: true };
  }
  const port = Number(process.env.CLAMAV_PORT ?? 3310);
  return new Promise<ScanResult>((resolve) => {
    const sock = net.connect({ host, port });
    let reply = "";
    let done = false;
    const finish = (r: ScanResult) => {
      if (done) return;
      done = true;
      sock.destroy();
      resolve(r);
    };
    sock.setTimeout(120_000, () => finish({ ok: false, reason: "The virus scan timed out. Please try again." }));
    sock.on("error", () => finish({ ok: false, reason: "The virus scanner could not be reached. Please try again later." }));
    sock.on("data", (d) => (reply += d.toString()));
    sock.on("close", () => {
      const r = reply.trim();
      if (/OK$/.test(r)) finish({ ok: true });
      else if (/FOUND$/.test(r)) finish({ ok: false, reason: "The file was rejected by the virus scanner." });
      else finish({ ok: false, reason: "The virus scan did not complete. Please try again." });
    });
    sock.on("connect", async () => {
      sock.write("zINSTREAM\0");
      try {
        for await (const chunk of createReadStream(abs, { highWaterMark: 64 * 1024 })) {
          const buf = chunk as Buffer;
          const len = Buffer.alloc(4);
          len.writeUInt32BE(buf.length);
          if (!sock.write(Buffer.concat([len, buf]))) await new Promise((r) => sock.once("drain", r));
        }
        sock.write(Buffer.alloc(4)); // zero-length chunk ends the stream
      } catch {
        finish({ ok: false, reason: "The file could not be scanned." });
      }
    });
  });
}
