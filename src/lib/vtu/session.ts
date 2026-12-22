import "server-only";
import { cookies } from "next/headers";
import { open, seal } from "@/lib/secret-box";
import type { Cookies } from "./client";

/**
 * The reader's VTU sign-in. Only the upstream cookies are kept, sealed (AES-256-GCM, HKDF key for "vtu-session") inside an
 * httpOnly cookie on the reader's own browser. Nothing is stored in the database and the password is never kept.
 */
export const VTU_COOKIE = "vtu_session";
const INFO = "vtu-session";
export const MAX_SESSION_MS = 4 * 60 * 60 * 1000; // same as the upstream cookie (Max-Age 14400)

export type VtuSession = { name: string; cookies: Cookies; exp: number };

const secure = () => process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1";

export function sealSession(s: VtuSession): string {
  return seal(INFO, JSON.stringify(s), true);
}

export function unsealSession(value: string | undefined, now = Date.now()): VtuSession | null {
  if (!value) return null;
  const plain = open(INFO, value);
  if (!plain) return null;
  try {
    const s = JSON.parse(plain) as VtuSession;
    if (typeof s.exp !== "number" || s.exp <= now || typeof s.name !== "string" || !s.cookies || typeof s.cookies !== "object") return null;
    return s;
  } catch {
    return null;
  }
}

export async function getVtuSession(): Promise<VtuSession | null> {
  return unsealSession((await cookies()).get(VTU_COOKIE)?.value);
}

export async function setVtuSession(name: string, upstream: Cookies): Promise<void> {
  const exp = Date.now() + MAX_SESSION_MS;
  (await cookies()).set(VTU_COOKIE, sealSession({ name, cookies: upstream, exp }), {
    httpOnly: true,
    secure: secure(),
    sameSite: "lax",
    path: "/",
    maxAge: MAX_SESSION_MS / 1000,
  });
}

export async function clearVtuSession(): Promise<void> {
  (await cookies()).set(VTU_COOKIE, "", { httpOnly: true, secure: secure(), sameSite: "lax", path: "/", maxAge: 0 });
}
