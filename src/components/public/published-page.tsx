import type { Metadata } from "next";
import { buildRenderCtx, type PublishedPage } from "@/lib/cms/data";
import { richToPlain } from "@/lib/cms/richtext";
import { PageBody } from "./sections";

/** Render a published page snapshot (visitor view). */
export async function PublishedPageView({ page, crumbs, autoNews }: { page: PublishedPage; crumbs?: { label: string; href?: string }[]; autoNews?: boolean }) {
  const ctx = await buildRenderCtx(page.sections);
  return <PageBody title={page.title} crumbs={crumbs} sections={page.sections} ctx={ctx} autoNews={autoNews} />;
}

export function pageMetadata(page: PublishedPage): Metadata {
  const firstText = page.sections.find((s) => s.type === "text" && (s.data as { body: string }).body.trim());
  const description = firstText ? richToPlain((firstText.data as { body: string }).body).slice(0, 180) : undefined;
  return { title: page.title, description };
}
