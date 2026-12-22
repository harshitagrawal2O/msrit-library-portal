import net from "node:net";

/**
 * Small CIDR matcher for the "campus network" setting (campus.cidrs). Handles IPv4, IPv6 and IPv4-mapped IPv6
 * (::ffff:10.1.2.3). No dependencies. An entry without "/" means a single address. Bad input never matches.
 */

type Parsed = { bits: 32 | 128; value: bigint };

function v4ToBig(s: string): bigint {
  return s.split(".").reduce((acc, o) => (acc << BigInt(8)) + BigInt(Number(o)), BigInt(0));
}

function v6ToBig(input: string): bigint | null {
  let s = input;
  // trailing dotted IPv4 (::ffff:1.2.3.4) becomes two hex groups
  if (s.includes(".")) {
    const colon = s.lastIndexOf(":");
    const v4 = s.slice(colon + 1);
    if (!net.isIPv4(v4)) return null;
    const n = v4ToBig(v4);
    s = `${s.slice(0, colon + 1)}${((n >> BigInt(16)) & BigInt(0xffff)).toString(16)}:${(n & BigInt(0xffff)).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? head.length !== 8 : missing < 1) return null;
  const groups = halves.length === 1 ? head : [...head, ...Array<string>(missing).fill("0"), ...tail];
  let out = BigInt(0);
  for (const g of groups) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(g)) return null;
    out = (out << BigInt(16)) + BigInt(parseInt(g, 16));
  }
  return out;
}

export function parseIp(raw: string): Parsed | null {
  let s = raw.trim();
  if (s.startsWith("[") && s.endsWith("]")) s = s.slice(1, -1);
  const zone = s.indexOf("%");
  if (zone !== -1) s = s.slice(0, zone);
  if (net.isIPv4(s)) return { bits: 32, value: v4ToBig(s) };
  if (net.isIPv6(s)) {
    const v = v6ToBig(s);
    if (v === null) return null;
    // ::ffff:a.b.c.d is an IPv4 client seen through a dual-stack socket
    if (v >> BigInt(32) === BigInt(0xffff)) return { bits: 32, value: v & BigInt(0xffffffff) };
    return { bits: 128, value: v };
  }
  return null;
}

/** True when `ip` is inside `cidr` ("10.20.0.0/16", "2001:db8::/32" or a single address). */
export function ipInCidr(ip: string, cidr: string): boolean {
  const a = parseIp(ip);
  if (!a) return false;
  const [range, lenText, extra] = cidr.trim().split("/");
  if (extra !== undefined) return false;
  const b = parseIp(range ?? "");
  if (!b || b.bits !== a.bits) return false;
  let len: number = b.bits;
  if (lenText !== undefined) {
    if (!/^\d{1,3}$/.test(lenText)) return false;
    len = Number(lenText);
    if (len > b.bits) return false;
  }
  const shift = BigInt(b.bits - len);
  return a.value >> shift === b.value >> shift;
}

export function ipInAnyCidr(ip: string | null | undefined, cidrs: readonly string[]): boolean {
  if (!ip) return false;
  return cidrs.some((c) => ipInCidr(ip, c));
}

/** A readable reason when a CIDR line from the settings is not valid, or null. */
export function cidrProblem(cidr: string): string | null {
  const [range, lenText, extra] = cidr.trim().split("/");
  const b = parseIp(range ?? "");
  if (extra !== undefined || !b) return "Not a valid address range. Example: 10.20.0.0/16";
  if (lenText !== undefined && (!/^\d{1,3}$/.test(lenText) || Number(lenText) > b.bits)) return "The number after the slash is too large.";
  return null;
}
