import "server-only";
import { headers } from "next/headers";
import { getActor } from "@/lib/auth/guards";
import { metaFrom } from "@/lib/request-meta";
import { getSetting } from "@/lib/settings";

/** Parse an IPv4 or IPv6 text address into a BigInt and its bit length; null when it is not an address. */
export function parseIp(text: string): { value: bigint; bits: 32 | 128 } | null {
  const s = text.trim().replace(/^\[|\]$/g, "").split("%")[0];
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(s);
  const v4 = mapped ? mapped[1] : s;
  const m4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(v4);
  if (m4) {
    const parts = m4.slice(1).map(Number);
    if (parts.some((p) => p > 255)) return null;
    return { value: parts.reduce((acc, p) => (acc << BigInt(8)) + BigInt(p), BigInt(0)), bits: 32 };
  }
  if (!s.includes(":") || !/^[0-9a-f:]+$/i.test(s)) return null;
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - left.length - right.length;
  if ((halves.length === 1 && missing !== 0) || missing < 0 || (halves.length === 2 && missing < 1)) return null;
  const groups = [...left, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...right];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/i.test(g))) return null;
  return { value: groups.reduce((acc, g) => (acc << BigInt(16)) + BigInt(parseInt(g, 16)), BigInt(0)), bits: 128 };
}

/** "10.0.0.0/8", "192.168.1.5" (a single address) or an IPv6 range. Returns null when it is not valid. */
export function parseCidr(text: string): { value: bigint; bits: 32 | 128; prefix: number } | null {
  const [addr, p, ...rest] = text.trim().split("/");
  if (rest.length) return null;
  const ip = parseIp(addr);
  if (!ip) return null;
  const prefix = p === undefined ? ip.bits : /^\d{1,3}$/.test(p) ? Number(p) : NaN;
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > ip.bits) return null;
  return { ...ip, prefix };
}

export function ipInCidrs(ip: string | null | undefined, cidrs: string[]): boolean {
  if (!ip) return false;
  const addr = parseIp(ip);
  if (!addr) return false;
  for (const c of cidrs) {
    const r = parseCidr(c);
    if (!r || r.bits !== addr.bits) continue;
    const shift = BigInt(r.bits - r.prefix);
    if (addr.value >> shift === r.value >> shift) return true;
  }
  return false;
}

/** Is this request coming from the campus network (setting campus.cidrs)? False when the list is empty or the IP is unknown. */
export async function isCampusRequest(h?: Headers): Promise<boolean> {
  const cidrs = await getSetting("campus.cidrs");
  if (!cidrs.length) return false;
  const ip = metaFrom(h ?? (await headers())).ip;
  return ipInCidrs(ip, cidrs);
}

/** "Campus only" rule used for resources and available to course packs: campus network match, or any signed-in user. */
export async function campusAccess(h?: Headers): Promise<boolean> {
  if (await isCampusRequest(h)) return true;
  return !!(await getActor());
}
