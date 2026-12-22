import "server-only";
import { metaFrom } from "@/lib/request-meta";

/**
 * Small in-memory sliding-window limiter (per server process; fine for one app container, each instance counts on its own).
 * `take` records a hit and says whether it is allowed; `count`/`record` let a caller count only failures.
 */
const g = globalThis as unknown as { __rl?: Map<string, number[]> };
const store = (): Map<string, number[]> => (g.__rl ??= new Map<string, number[]>());

function recent(key: string, windowMs: number, now: number): number[] {
  const list = (store().get(key) ?? [] as number[]).filter((t: number) => now - t < windowMs);
  if (list.length) store().set(key, list);
  else store().delete(key);
  return list;
}

export function count(key: string, windowMs: number): number {
  return recent(key, windowMs, Date.now()).length;
}

export function record(key: string, windowMs: number): void {
  const now = Date.now();
  const list = recent(key, windowMs, now);
  list.push(now);
  store().set(key, list);
  if (store().size > 5000) for (const k of [...store().keys()].slice(0, 1000)) store().delete(k);
}

/** Records a hit and returns ok=false (with seconds to wait) once `limit` hits already fall in the window. */
export function take(key: string, limit: number, windowMs: number): { ok: boolean; retryAfter: number } {
  const now = Date.now();
  const list = recent(key, windowMs, now);
  if (list.length >= limit) return { ok: false, retryAfter: Math.max(1, Math.ceil((windowMs - (now - list[0])) / 1000)) };
  record(key, windowMs);
  return { ok: true, retryAfter: 0 };
}

/** Per-client bucket: the client IP when TRUST_PROXY=1 (see request-meta), else the user agent. */
export function clientKey(h: Headers): string {
  const ip = metaFrom(h).ip;
  return ip ? `ip:${ip}` : `ua:${(h.get("user-agent") ?? "none").slice(0, 120)}`;
}
