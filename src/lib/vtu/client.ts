import "server-only";
import { greetingName, linkOnlyResult, LINK_ONLY, looksLoggedOut, parseCounter, parseResults, PUBLISHERS, publisherName, type PublisherResult } from "./parse";

/**
 * Server-side client for the VTU Consortium remote access platform (MapMyAccess). The host is fixed: no caller can
 * choose a URL, so this cannot be pointed at another server. The password is used once, in memory, in `vtuLogin`.
 */
const ORIGIN = "https://access.vtuconsortium.com";
const LIB = "/msrit";
const UA = "Mozilla/5.0 (compatible; MSRITLibraryPortal/1.0)";
export const PER_PUBLISHER_TIMEOUT_MS = 25_000;
const ALLOWED_COOKIE = /^(MapMyAccess-|mma-|AWSALB)/;

export type Cookies = Record<string, string>;
export class SessionExpired extends Error {}

export const REMOTE_SIGN_IN_URL = `${ORIGIN}${LIB}`;
export const remoteSearchLink = (kw: string) => `${ORIGIN}${LIB}/fss?SearchKeyword=${encodeURIComponent(kw.slice(0, 200))}`;

const cookieHeader = (c: Cookies) => Object.entries(c).map(([k, v]) => `${k}=${v}`).join("; ");

function mergeCookies(into: Cookies, res: Response) {
  for (const line of res.headers.getSetCookie()) {
    const [pair, ...attrs] = line.split(";");
    const eq = pair.indexOf("=");
    if (eq < 1) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (!ALLOWED_COOKIE.test(name)) continue;
    const maxAge = attrs.map((a) => a.trim().match(/^max-age=(-?\d+)/i)?.[1]).find(Boolean);
    if (value === "" || value === "deleted" || (maxAge !== undefined && Number(maxAge) <= 0)) delete into[name];
    else into[name] = value;
  }
}

export type LoginResult = { ok: true; name: string; cookies: Cookies } | { ok: false; reason: "invalid" | "unreachable" };

/** Signs in. The password is only placed in the request body; it is never logged, stored or returned. */
export async function vtuLogin(username: string, password: string): Promise<LoginResult> {
  try {
    const res = await fetch(`${ORIGIN}/mma-auth/MapMyAccess-login?redirect=false`, {
      method: "POST",
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
      headers: { "content-type": "application/json", origin: ORIGIN, referer: `${ORIGIN}${LIB}`, "user-agent": UA },
      body: JSON.stringify({ username, password, libid: LIB, Type: "MapMyAccess" }),
    });
    if (res.status >= 500) return { ok: false, reason: "unreachable" };
    if (res.status !== 200) return { ok: false, reason: "invalid" };
    const body = (await res.json().catch(() => null)) as { success?: boolean; msg?: string } | null;
    if (!body || body.success !== true) return { ok: false, reason: "invalid" };
    const cookies: Cookies = {};
    mergeCookies(cookies, res);
    if (!Object.keys(cookies).some((k) => k.startsWith("MapMyAccess-auth") || k.startsWith("mma-consortia-auth"))) return { ok: false, reason: "invalid" };
    return { ok: true, name: greetingName(body.msg) || "VTU user", cookies };
  } catch {
    return { ok: false, reason: "unreachable" };
  }
}

async function get(path: string, cookies: Cookies, timeoutMs: number): Promise<{ text: string; cookies: Cookies }> {
  const res = await fetch(`${ORIGIN}${path}`, {
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
    headers: { cookie: cookieHeader(cookies), "user-agent": UA, accept: "text/html,application/json,*/*", referer: `${ORIGIN}${LIB}/fss` },
  });
  if (res.status === 301 || res.status === 302 || res.status === 303 || res.status === 307 || res.status === 308 || res.status === 401 || res.status === 403) throw new SessionExpired();
  if (!res.ok) throw new Error(`VTU answered ${res.status}`);
  const text = await res.text();
  const next = { ...cookies };
  mergeCookies(next, res);
  return { text, cookies: next };
}

const publisherParams = (kw: string, ids: string[], page: number, publisherId: string) =>
  new URLSearchParams({
    SearchKeyword: kw,
    alignPublishersIDs: JSON.stringify(ids),
    pagenum: String(page),
    searchOffset: "1",
    service: "fss",
    publisherName: publisherId,
  }).toString();

/** Hit counts for each selected publisher (one fast request). */
export async function vtuCounts(cookies: Cookies, kw: string, ids: string[]) {
  const { text } = await get(`${LIB}/fsscounter?${publisherParams(kw, ids, 1, ids[0] ?? "")}`, cookies, 20_000);
  if (looksLoggedOut(text)) throw new SessionExpired();
  return parseCounter(text);
}

/** Results of one publisher. Never throws except SessionExpired: a slow or failing publisher becomes a status. */
export async function vtuPublisherResults(cookies: Cookies, kw: string, ids: string[], publisherId: string, page: number, count: number | null, retried = false): Promise<PublisherResult> {
  const name = publisherName(publisherId);
  try {
    const { text } = await get(`${LIB}/fss?${publisherParams(kw, ids, page, publisherId)}`, cookies, PER_PUBLISHER_TIMEOUT_MS);
    if (looksLoggedOut(text)) throw new SessionExpired();
    const { results, unavailable } = parseResults(text, name);
    // Seen live: VTU sometimes answers with open-access DOAB book records instead of the publisher's own content (always for
    // unsupported publishers, intermittently for others under load). Showing those under the publisher's name would mislead,
    // so they are dropped, after one retry in case it was the intermittent kind.
    const doabOnly = () => results.length > 0 && results.every((r) => /doab/i.test(r.publisher));
    if (doabOnly() && !retried) {
      return vtuPublisherResults(cookies, kw, ids, publisherId, page, count, true);
    }
    if (doabOnly()) {
      return { id: publisherId, name, count, results: [], status: "unavailable", note: "VTU returned no records from this publisher for this search." };
    }
    const status = unavailable && results.length === 0 ? "unavailable" : results.length === 0 ? "empty" : "ok";
    return { id: publisherId, name, count, results, status };
  } catch (e) {
    if (e instanceof SessionExpired) throw e;
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    return { id: publisherId, name, count, results: [], status: timedOut ? "timeout" : "unavailable" };
  }
}

export const validPublisherIds = (ids: unknown): string[] => {
  const known = new Set<string>(PUBLISHERS.map((p) => p.id));
  const list = Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string" && known.has(x)) : [];
  return list.length ? [...new Set(list)] : PUBLISHERS.map((p) => p.id);
};

export type FederatedEvent =
  | { type: "counts"; counts: { id: string; name: string; count: number }[] }
  | { type: "publisher"; publisher: PublisherResult };

/**
 * Counts first, then every publisher in parallel. `onEvent` fires as each part arrives (the route streams them).
 * Throws SessionExpired if the upstream session is gone.
 */
export async function vtuFederatedSearch(cookies: Cookies, kw: string, publisherIds: string[], page: number, onEvent?: (e: FederatedEvent) => void): Promise<{ counts: { id: string; name: string; count: number }[]; publishers: PublisherResult[] }> {
  // Publishers that VTU's combined search does not index are answered with a deep link and never fetched.
  const linkOnly = publisherIds.map((id) => linkOnlyResult(id, kw)).filter((p): p is PublisherResult => !!p);
  const searched = publisherIds.filter((id) => !LINK_ONLY[id]);
  let counts: { id: string; name: string; count: number }[] = [];
  if (searched.length === 0) {
    onEvent?.({ type: "counts", counts: [] });
    for (const p of linkOnly) onEvent?.({ type: "publisher", publisher: p });
    return { counts, publishers: linkOnly };
  }
  try {
    counts = await vtuCounts(cookies, kw, searched);
  } catch (e) {
    if (e instanceof SessionExpired) throw e;
  }
  onEvent?.({ type: "counts", counts });
  for (const p of linkOnly) onEvent?.({ type: "publisher", publisher: p });
  const countOf = (id: string) => counts.find((c) => c.id === id)?.count ?? null;
  const settled = await Promise.allSettled(
    searched.map(async (id) => {
      const known = countOf(id);
      // A publisher the counter reports as 0 has nothing to fetch.
      const p: PublisherResult = known === 0 ? { id, name: publisherName(id), count: 0, results: [], status: "empty" } : await vtuPublisherResults(cookies, kw, searched, id, page, known);
      onEvent?.({ type: "publisher", publisher: p });
      return p;
    }),
  );
  const expired = settled.find((s) => s.status === "rejected" && s.reason instanceof SessionExpired);
  if (expired) throw new SessionExpired();
  return { counts, publishers: [...linkOnly, ...settled.flatMap((s) => (s.status === "fulfilled" ? [s.value] : []))] };
}
