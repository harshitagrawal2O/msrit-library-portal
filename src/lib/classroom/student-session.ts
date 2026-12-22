import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { studentCookieName } from "./config";

/**
 * Students have no account. After they enter an enrolled USN we set a signed, short-lived, httpOnly cookie that binds
 * that USN to one request code. Every later step (question files, upload, confirmation) reads the USN from here and
 * never from the URL or a form field, so nobody can act for a USN they did not enter first.
 *
 * Secret: SESSION_SECRET. Development falls back to a fixed value and says so once. Production refuses to run without it.
 */
const SESSION_MS = 4 * 60 * 60 * 1000;
const g = globalThis as unknown as { __stuSecretWarned?: boolean };

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET must be set (at least 16 characters).");
  if (!g.__stuSecretWarned) {
    g.__stuSecretWarned = true;
    console.warn("[classroom] SESSION_SECRET is not set: using an insecure development secret for student cookies.");
  }
  return "dev-only-student-session-secret-do-not-use";
}

const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("base64url");

export function makeStudentToken(usn: string, code: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ u: usn, c: code, e: now + SESSION_MS })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function readStudentToken(token: string | undefined, code: string): { usn: string } | null {
  if (!token) return null;
  const [payload, mac] = token.split(".");
  if (!payload || !mac) return null;
  const expected = sign(payload);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { u?: string; c?: string; e?: number };
    if (!d.u || d.c !== code || typeof d.e !== "number" || d.e < Date.now()) return null;
    return { usn: d.u };
  } catch {
    return null;
  }
}

/** The USN this browser entered for this request code, or null. */
export async function getStudentSession(code: string): Promise<{ usn: string } | null> {
  return readStudentToken((await cookies()).get(studentCookieName(code))?.value, code);
}

export async function setStudentSession(usn: string, code: string): Promise<void> {
  (await cookies()).set(studentCookieName(code), makeStudentToken(usn, code), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MS / 1000,
  });
}

export async function clearStudentSession(code: string): Promise<void> {
  (await cookies()).delete(studentCookieName(code));
}
