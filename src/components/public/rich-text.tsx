import { Fragment } from "react";
import clsx from "clsx";
import { parseRich, type Inline } from "@/lib/cms/richtext";
import { SmartLink } from "./smart-link";

export function Inlines({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((n, i) => {
        switch (n.t) {
          case "text":
            return <Fragment key={i}>{n.v}</Fragment>;
          case "bold":
            return (
              <strong key={i} className="font-semibold text-ink">
                <Inlines nodes={n.v} />
              </strong>
            );
          case "br":
            return <br key={i} />;
          case "link":
            return (
              <SmartLink key={i} href={n.href} className="text-rose underline underline-offset-2 hover:text-rose-2">
                {n.v}
              </SmartLink>
            );
        }
      })}
    </>
  );
}

/**
 * Renders the stored text markup (see lib/cms/richtext.ts) as React elements. Nothing here injects HTML.
 * Inside a section that already has a heading, "##" becomes an h3 and "###" an h4.
 */
export function RichText({ source, className, centered }: { source: string; className?: string; centered?: boolean }) {
  const blocks = parseRich(source);
  if (!blocks.length) return null;
  return (
    <div className={clsx("space-y-4 text-[1.04rem] leading-relaxed text-text", centered && "text-center", className)}>
      {blocks.map((b, i) => {
        switch (b.t) {
          case "h2":
            return (
              <h3 key={i} className="font-display pt-2 text-xl font-bold text-ink">
                <Inlines nodes={b.v} />
              </h3>
            );
          case "h3":
            return (
              <h4 key={i} className="font-display pt-1 text-lg font-bold text-ink">
                <Inlines nodes={b.v} />
              </h4>
            );
          case "p":
            return (
              <p key={i}>
                <Inlines nodes={b.v} />
              </p>
            );
          case "ul":
          case "ol": {
            const Tag = b.t;
            return (
              <Tag key={i} className={clsx("space-y-1.5 pl-6 text-left", b.t === "ul" ? "list-disc" : "list-decimal", "marker:text-rose")}>
                {b.items.map((it, j) => (
                  <li key={j}>
                    <Inlines nodes={it} />
                  </li>
                ))}
              </Tag>
            );
          }
        }
      })}
    </div>
  );
}
