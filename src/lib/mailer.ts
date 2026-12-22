import "server-only";
import nodemailer from "nodemailer";
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

export type Delivery = { ok: true; via: "smtp" | "outbox" } | { ok: false; reason: string };
export type Mail = { to: string; subject: string; text: string; replyTo?: string };

export const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

/**
 * Sends one email.
 *  - SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS / SMTP_FROM set (the college SMTP server): sent for real.
 *  - Otherwise, outside production, the message is appended to .data/outbox.jsonl so invites and resets are testable.
 *  - Otherwise ok:false, and the caller shows the setup link to the person who created the account.
 */
export async function sendMail(msg: Mail): Promise<Delivery> {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (SMTP_HOST) {
    const port = Number(SMTP_PORT ?? 587);
    const transport = nodemailer.createTransport({
      host: SMTP_HOST,
      port,
      secure: port === 465,
      auth: SMTP_USER && SMTP_PASS ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
    });
    await transport.sendMail({ from: SMTP_FROM ?? "MSRIT Library <no-reply@localhost>", ...msg });
    return { ok: true, via: "smtp" };
  }
  if (process.env.NODE_ENV !== "production") {
    const dir = path.join(process.cwd(), ".data");
    await mkdir(dir, { recursive: true });
    await appendFile(path.join(dir, "outbox.jsonl"), JSON.stringify({ at: new Date().toISOString(), ...msg }) + "\n");
    return { ok: true, via: "outbox" };
  }
  return { ok: false, reason: "Email delivery is not configured on this server." };
}
