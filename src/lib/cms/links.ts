/**
 * Link rules for everything an editor can type into a page: only http(s), mailto, tel, in-page anchors and paths on
 * this site. Anything else (javascript:, data:, vbscript: ...) is refused on save and again on render.
 * Pure functions, safe to import from client and server code.
 */
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f\s]/;

export function isSafeHref(raw: string): boolean {
  const v = raw.trim();
  if (!v || v.length > 2000) return false;
  if (v.startsWith("/")) return !v.startsWith("//") && !v.includes("\\") && !/[\u0000-\u001f\u007f]/.test(v);
  if (v.startsWith("#")) return !CONTROL.test(v);
  if (/^mailto:/i.test(v)) return v.length > 7 && !CONTROL.test(v);
  if (/^tel:/i.test(v)) return /^tel:\+?[0-9()\-.;,#*]{3,}$/i.test(v);
  if (/^https?:\/\//i.test(v)) {
    if (/[\u0000-\u001f\u007f\s]/.test(v)) return false;
    try {
      const u = new URL(v);
      return (u.protocol === "http:" || u.protocol === "https:") && !!u.hostname;
    } catch {
      return false;
    }
  }
  return false;
}

/** The link if it is allowed, otherwise null (the renderer then shows plain text). */
export function safeHref(raw?: string | null): string | null {
  if (!raw) return null;
  const v = raw.trim();
  return isSafeHref(v) ? v : null;
}

export const isExternalHref = (href: string) => /^https?:\/\//i.test(href);
export const LINK_PROBLEM =
  "Use a web address starting with https://, an email link starting with mailto:, a phone link starting with tel:, or a page on this site starting with /.";

/** Video id from a YouTube watch, share or embed link, or null. */
export function youtubeId(url: string): string | null {
  try {
    const u = new URL(url.trim());
    const host = u.hostname.replace(/^www\.|^m\./, "");
    let id: string | null = null;
    if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0];
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      if (u.pathname === "/watch") id = u.searchParams.get("v");
      else {
        const m = /^\/(embed|shorts|live)\/([^/]+)/.exec(u.pathname);
        if (m) id = m[2];
      }
    }
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}
