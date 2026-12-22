import Link from "next/link";
import type { ReactNode } from "react";
import { isExternalHref, safeHref } from "@/lib/cms/links";

/** Tiny, safe markdown for chat replies: paragraphs, bullet lists, **bold** and [links](url). Everything renders through React. */
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]{1,300})\]\(([^)\s]{1,2000})\)/g;
  let last = 0;
  let i = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) out.push(<strong key={`${key}b${i++}`}>{m[1]}</strong>);
    else {
      const href = safeHref(m[3]);
      if (!href) out.push(m[2]);
      else if (isExternalHref(href))
        out.push(
          <a key={`${key}l${i++}`} href={href} target="_blank" rel="noopener noreferrer">
            {m[2]}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>,
        );
      else if (href.startsWith("/")) out.push(<Link key={`${key}l${i++}`} href={href}>{m[2]}</Link>);
      else out.push(<a key={`${key}l${i++}`} href={href}>{m[2]}</a>);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const flush = (k: number) => {
    if (list.length) {
      blocks.push(
        <ul key={`ul${k}`}>
          {list.map((l, i) => (
            <li key={i}>{inline(l, `li${k}-${i}`)}</li>
          ))}
        </ul>,
      );
      list = [];
    }
  };
  text.split("\n").forEach((line, k) => {
    const li = line.match(/^\s*(?:[-*]|\d+\.)\s+(.*)$/);
    if (li) list.push(li[1]);
    else {
      flush(k);
      if (line.trim()) blocks.push(<p key={`p${k}`}>{inline(line.replace(/^#{1,3}\s+/, ""), `p${k}`)}</p>);
    }
  });
  flush(9999);
  return <>{blocks}</>;
}
