import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PublishedPageView, pageMetadata } from "@/components/public/published-page";
import { getPublishedPage } from "@/lib/cms/data";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const page = await getPublishedPage(slug);
  return page ? pageMetadata(page) : { title: "Page not found" };
}

export default async function SitePage({ params }: Props) {
  const { slug } = await params;
  if (slug === "home") redirect("/");
  const page = await getPublishedPage(slug);
  if (!page) notFound();
  return <PublishedPageView page={page} />;
}
