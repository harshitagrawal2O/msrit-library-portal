"use client";

import type { ReactNode } from "react";
import { openSathne, parseHash } from "./open";

/**
 * A link that opens the Sathne widget (optionally asking a question). The href is a `#sathne` hash so it still points
 * somewhere meaningful before the script loads; a click opens the widget without changing the address.
 */
export function AskSathne({ prompt, className, children }: { prompt?: string; className?: string; children: ReactNode }) {
  const href = prompt ? `#sathne=${encodeURIComponent(prompt)}` : "#sathne";
  return (
    <a
      href={href}
      className={className}
      onClick={(e) => {
        e.preventDefault();
        openSathne(parseHash(href) ?? {});
      }}
    >
      {children}
    </a>
  );
}
