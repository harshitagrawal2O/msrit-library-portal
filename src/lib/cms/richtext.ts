/**
 * Rich text is stored as plain text in a tiny markup, never as HTML:
 *   ## Heading        ### Smaller heading
 *   - item            1. item
 *   **bold**          [label](https://link)
 *   a blank line starts a new paragraph
 * `parseRich` turns it into a typed tree that React renders node by node, so no editor input can inject markup or script.
 * Link targets are checked with isSafeHref; an unsafe link renders as plain text.
 */
import { safeHref } from "./links";

export type Inline = { t: "text"; v: string } | { t: "bold"; v: Inline[] } | { t: "link"; href: string; v: string } | { t: "br" };
export type RichBlock =
  | { t: "h2" | "h3"; v: Inline[] }
  | { t: "p"; v: Inline[] }
  | { t: "ul" | "ol"; items: Inline[][] };

const INLINE = /\*\*([^*]+)\*\*|\[([^\]]{1,300})\]\(([^)\s]{1,2000})\)/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  INLINE.lastIndex = 0;
  for (let m = INLINE.exec(text); m; m = INLINE.exec(text)) {
    if (m.index > last) out.push({ t: "text", v: text.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ t: "bold", v: [{ t: "text", v: m[1] }] });
    else {
      const href = safeHref(m[3]);
      out.push(href ? { t: "link", href, v: m[2] } : { t: "text", v: m[2] });
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ t: "text", v: text.slice(last) });
  return out;
}

function withBreaks(lines: string[]): Inline[] {
  const out: Inline[] = [];
  lines.forEach((l, i) => {
    if (i > 0) out.push({ t: "br" });
    out.push(...parseInline(l));
  });
  return out;
}

export function parseRich(src: string): RichBlock[] {
  const blocks: RichBlock[] = [];
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  let para: string[] = [];
  let list: { kind: "ul" | "ol"; items: string[] } | null = null;
  const flushPara = () => {
    if (para.length) blocks.push({ t: "p", v: withBreaks(para) });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push({ t: list.kind, items: list.items.map(parseInline) });
    list = null;
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const trimmed = line.trim();
    let m: RegExpExecArray | null;
    if (!trimmed) {
      flushPara();
      flushList();
    } else if ((m = /^(#{2,3})\s+(.+)$/.exec(trimmed))) {
      flushPara();
      flushList();
      blocks.push({ t: m[1].length === 2 ? "h2" : "h3", v: parseInline(m[2]) });
    } else if ((m = /^[-*]\s+(.+)$/.exec(trimmed))) {
      flushPara();
      if (list?.kind !== "ul") {
        flushList();
        list = { kind: "ul", items: [] };
      }
      list.items.push(m[1]);
    } else if ((m = /^\d{1,3}[.)]\s+(.+)$/.exec(trimmed))) {
      flushPara();
      if (list?.kind !== "ol") {
        flushList();
        list = { kind: "ol", items: [] };
      }
      list.items.push(m[1]);
    } else {
      flushList();
      para.push(trimmed);
    }
  }
  flushPara();
  flushList();
  return blocks;
}

/** Plain text of a rich string (used for page descriptions and search). */
export function richToPlain(src: string): string {
  return src
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^(#{2,3}|[-*]|\d+[.)])\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}
