import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PublishedPageView, pageMetadata } from "@/components/public/published-page";
import { getPublishedPage } from "@/lib/cms/data";

type Props = { params: Promise<{ code: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code, slug } = await params;
  const page = await getPublishedPage(slug, code);
  return page ? pageMetadata(page) : { title: "Page not found" };
}

export default async function DepartmentSubPage({ params }: Props) {
  const { code, slug } = await params;
  if (slug === "home") redirect(`/departments/${code.toLowerCase()}`);
  const page = await getPublishedPage(slug, code);
  if (!page || !page.department) notFound();
  return (
    <PublishedPageView
      page={page}
      crumbs={[
        { label: "Departments", href: "/departments" },
        { label: page.department.name, href: `/departments/${page.department.code.toLowerCase()}` },
      ]}
    />
  );
}
