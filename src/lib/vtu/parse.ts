import * as cheerio from "cheerio";

/** Pure parsing helpers for the VTU Consortium (MapMyAccess) federated search. No network, no secrets. */

export const PUBLISHERS = [
  { id: "65a76da4c8e95916203978e3", name: "Springer" },
  { id: "65a76ff6c8e95916203978e5", name: "IEEE" },
  { id: "65b0c61db48da3f4162c2a52", name: "Emerald" },
  { id: "65bb9fff6b83b5a1605a8f4b", name: "ScienceDirect" },
  { id: "66d7ecf0704a10641a8ba1ec", name: "EBSCO" },
  { id: "69ef5ef9caac0436839b3485", name: "Taylor & Francis journals" },
  { id: "67b81400c181988192e764a2", name: "Cambridge University Press Journals" },
] as const;

export type VtuResult = {
  title: string;
  publisher: string;
  type: string;
  date: string;
  authors: string;
  doi: string;
  issn: string;
  /** Proxied full-text link on the VTU proxy domain. Opens only while the reader is also signed in to VTU. */
  url: string;
  abstractSnippet: string;
};

/** `link_only`: VTU's combined search does not cover this publisher; `searchUrl` opens the publisher's own search through the VTU proxy. */
export type PublisherStatus = "ok" | "empty" | "timeout" | "unavailable" | "link_only";
export type PublisherResult = { id: string; name: string; count: number | null; results: VtuResult[]; status: PublisherStatus; note?: string; searchUrl?: string };

const enc = (kw: string) => encodeURIComponent(kw.slice(0, 200));
/**
 * Publishers that VTU's federated search does not index (checked live: no count, and /fss falls back to open-access DOAB records;
 * VTU's own site behaves the same). Their own sites work through the VTU proxy in a signed-in browser, so we only build a link.
 * They are never fetched from the server (IEEE answers bots with HTTP 418).
 */
export const LINK_ONLY: Record<string, { label: string; url: (kw: string) => string }> = {
  "65a76ff6c8e95916203978e5": { label: "IEEE Xplore", url: (kw) => `https://ieeexplore-ieee-org.access.vtuconsortium.com/search/searchresult.jsp?queryText=${enc(kw)}&newsearch=true` },
  "65bb9fff6b83b5a1605a8f4b": { label: "ScienceDirect", url: (kw) => `https://www-sciencedirect-com.access.vtuconsortium.com/search?qs=${enc(kw)}` },
};
export const LINK_ONLY_NOTE = "VTU's combined search does not cover this publisher. Use the link to search it directly (opens through VTU).";

export function linkOnlyResult(id: string, kw: string): PublisherResult | null {
  const l = LINK_ONLY[id];
  return l ? { id, name: publisherName(id), count: null, results: [], status: "link_only", note: LINK_ONLY_NOTE, searchUrl: l.url(kw) } : null;
}

/** A link on the VTU proxy domain (a result link), as opposed to the VTU sign-in page itself. */
export const isVtuProxyHost = (host: string) => /^[a-z0-9-]+\.access\.vtuconsortium\.com$/i.test(host);

export const publisherName = (id: string) => PUBLISHERS.find((p) => p.id === id)?.name ?? "Publisher";

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const PROXY_HOST = /^[a-z0-9-]+\.access\.vtuconsortium\.com$/i;

/** Only links that stay on the VTU proxy domain, or a DOI resolver, are passed to the browser. */
export function safeResultUrl(raw: string): string {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    if (PROXY_HOST.test(u.hostname) || u.hostname === "access.vtuconsortium.com" || u.hostname === "doi.org" || u.hostname === "dx.doi.org") return u.toString();
  } catch {
    /* not a URL */
  }
  return "";
}

/** True when the page is the sign-in / landing page and not search output. */
export function looksLoggedOut(html: string): boolean {
  if (html.includes('id="federatedSearchDiv"')) return false;
  return /MapMyAccess-login|name=["']password["']|type=["']password["']/i.test(html);
}

export function parseResults(html: string, fallbackPublisher = ""): { results: VtuResult[]; unavailable: boolean } {
  const $ = cheerio.load(html);
  const root = $("#federatedSearchDiv").length ? $("#federatedSearchDiv") : $("body");
  const flag = root.find(".publisherUnavailable").first();
  const unavailable = flag.length > 0 && (clean(flag.text()).length > 0 || !/display\s*:\s*none/i.test(flag.attr("style") ?? ""));
  const results: VtuResult[] = [];
  root.find(".result-card").each((_, el) => {
    const card = $(el);
    const a = card.find(".rc-title a").first();
    const title = clean(a.text());
    if (!title) return;
    const ids = card
      .find(".rc-id")
      .map((__, e) => ({ label: clean($(e).find("b").first().text()).toUpperCase(), value: clean($(e).find("a").first().text()) }))
      .get();
    const doi = ids.find((i) => i.label === "DOI" && /^10\.\d{4,9}\//.test(i.value))?.value ?? "";
    const issn = ids.find((i) => i.label === "ISSN")?.value ?? "";
    const absText = clean(card.find(".rc-abstract-body").first().text()).replace(/^Abstract\s*/i, "");
    results.push({
      title,
      publisher: clean(card.find(".rc-source").first().text()) || fallbackPublisher,
      type: clean(card.find(".rc-type").first().text()),
      date: clean(card.find(".rc-date").first().text()),
      authors: clean(card.find(".rc-author").first().text()).replace(/,\s*$/, ""),
      doi,
      issn,
      url: safeResultUrl(a.attr("href") ?? ""),
      abstractSnippet: absText.length > 400 ? absText.slice(0, 397).trimEnd() + "..." : absText,
    });
  });
  return { results, unavailable };
}

/** The counter endpoint returns one JSON object per line: {"id":"...","count":1006424,"name":"Springer"}. */
export function parseCounter(text: string): { id: string; name: string; count: number }[] {
  const out: { id: string; name: string; count: number }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t.startsWith("{")) continue;
    try {
      const o = JSON.parse(t) as { id?: unknown; count?: unknown; name?: unknown };
      if (typeof o.id === "string" && /^[a-f0-9]{24}$/.test(o.id)) {
        const count = Number(o.count);
        out.push({ id: o.id, name: typeof o.name === "string" ? o.name.slice(0, 80) : publisherName(o.id), count: Number.isFinite(count) ? count : 0 });
      }
    } catch {
      /* skip a malformed line */
    }
  }
  return out;
}

/** "Welcome Mr. NAME" -> "Mr. NAME". Letters, spaces, dots and hyphens only, so nothing odd is ever rendered. */
export function greetingName(msg: unknown): string {
  const s = typeof msg === "string" ? msg.replace(/^\s*welcome[\s,:]*/i, "") : "";
  return s.replace(/[^\p{L}\s.'-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 60);
}
