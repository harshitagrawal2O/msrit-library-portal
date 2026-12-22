import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Optional access code in front of the whole site (staging / pre-launch). Off when SITE_ACCESS_CODE is not set.
 * The cookie holds an HMAC of the code, so changing the code signs everyone out. No dependency on the database
 * or on server-only modules: it is also used by src/proxy.ts.
 */
export const GATE_COOKIE = "site_gate";
export const GATE_MAX_AGE = 60 * 60 * 12;

export function gateCode(): string | null {
  const c = process.env.SITE_ACCESS_CODE?.trim();
  return c ? c : null;
}

export function gateToken(code: string): string {
  const key = process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16 ? process.env.SESSION_SECRET : code;
  return createHmac("sha256", key).update(`site-gate|v1|${code}`).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const x = createHmac("sha256", "cmp").update(a).digest();
  const y = createHmac("sha256", "cmp").update(b).digest();
  return timingSafeEqual(x, y);
}

export function cookieOk(value: string | undefined, code: string): boolean {
  return !!value && safeEqual(value, gateToken(code));
}

/** Only same-site relative paths are allowed as the page to return to. */
export function safeNext(n: string | null | undefined): string {
  if (!n || !n.startsWith("/") || n.startsWith("//") || n.startsWith("/\\") || n.startsWith("/access")) return "/";
  return n;
}
