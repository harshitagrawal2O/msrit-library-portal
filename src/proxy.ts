import { NextResponse, type NextRequest } from "next/server";
import { GATE_COOKIE, cookieOk, gateCode } from "@/lib/site-gate";

/** Access-code gate for the whole site while SITE_ACCESS_CODE is set (staging). Health checks stay open. */
export function proxy(req: NextRequest) {
  const code = gateCode();
  if (!code) return NextResponse.next();
  if (cookieOk(req.cookies.get(GATE_COOKIE)?.value, code)) return NextResponse.next();
  const url = req.nextUrl.clone();
  const next = req.nextUrl.pathname + req.nextUrl.search;
  if (req.method !== "GET" && req.method !== "HEAD") return new NextResponse("Access code required", { status: 401 });
  url.pathname = "/access";
  url.search = next === "/" ? "" : `?next=${encodeURIComponent(next)}`;
  const res = NextResponse.redirect(url, 307);
  res.headers.set("cache-control", "no-store");
  res.headers.set("x-robots-tag", "noindex, nofollow");
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|api/health|api/access|access$).*)"],
};
