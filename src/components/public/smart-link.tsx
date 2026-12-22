import Link from "next/link";
import type { ReactNode } from "react";
import { isExternalHref, safeHref } from "@/lib/cms/links";

/**
 * The only way editor-supplied links reach the page. An address that is not http(s), mailto, tel, an anchor or a path
 * on this site renders as plain text, so a javascript: or data: link can never become clickable.
 */
export function SmartLink({ href, children, className, newTab }: { href?: string | null; children: ReactNode; className?: string; newTab?: boolean }) {
  const h = safeHref(href);
  if (!h) return <span className={className}>{children}</span>;
  if (isExternalHref(h) || newTab) {
    return (
      <a href={h} className={className} target="_blank" rel="noopener noreferrer">
        {children}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    );
  }
  if (h.startsWith("/")) {
    return (
      <Link href={h} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <a href={h} className={className}>
      {children}
    </a>
  );
}
