import "server-only";
import { headers } from "next/headers";

export type RequestMeta = { ip: string | null; userAgent: string | null; deviceType: "mobile" | "tablet" | "desktop" };

export function deviceTypeOf(ua: string | null): RequestMeta["deviceType"] {
  if (!ua) return "desktop";
  if (/ipad|tablet/i.test(ua)) return "tablet";
  if (/mobi|android|iphone/i.test(ua)) return "mobile";
  return "desktop";
}

/**
 * Client IP. X-Forwarded-For is only trusted when TRUST_PROXY=1 (set it in Docker Compose, where Nginx sets the header
 * and overwrites anything the client sent). Otherwise the value is null and rate limits fall back to the user agent bucket.
 */
export function metaFrom(h: Headers): RequestMeta {
  const ua = h.get("user-agent");
  let ip: string | null = null;
  if (process.env.TRUST_PROXY === "1") {
    ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  }
  return { ip, userAgent: ua?.slice(0, 300) ?? null, deviceType: deviceTypeOf(ua) };
}

export async function requestMeta(): Promise<RequestMeta> {
  return metaFrom(await headers());
}

/** For route handlers that change data: reject cross-site form posts. Server Actions already check Origin in Next. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // same-origin GET/navigations and non-browser clients carry no Origin
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
