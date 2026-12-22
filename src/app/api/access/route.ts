import { NextResponse } from "next/server";
import { GATE_COOKIE, GATE_MAX_AGE, gateCode, gateToken, safeEqual, safeNext } from "@/lib/site-gate";
import { clientKey, count, record } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Checks the access code and sets the gate cookie. 8 wrong codes per 15 minutes per visitor, then wait. */
export async function POST(req: Request) {
  const code = gateCode();
  const form = await req.formData().catch(() => null);
  const next = safeNext(String(form?.get("next") ?? "/"));
  const origin = new URL(req.url).origin;
  const back = (q: string) => NextResponse.redirect(new URL(`/access?${q}`, origin), 303);
  if (!code) return NextResponse.redirect(new URL(next, origin), 303);
  const key = `gate:${clientKey(req.headers)}`;
  if (count(key, 15 * 60_000) >= 8) return back(`error=wait&next=${encodeURIComponent(next)}`);
  const given = String(form?.get("code") ?? "").trim();
  if (!given || given.length > 200 || !safeEqual(given, code)) {
    record(key, 15 * 60_000);
    return back(`error=bad&next=${encodeURIComponent(next)}`);
  }
  const res = NextResponse.redirect(new URL(next, origin), 303);
  res.cookies.set(GATE_COOKIE, gateToken(code), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: GATE_MAX_AGE,
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
  });
  return res;
}
