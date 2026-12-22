import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PublishedPageView, pageMetadata } from "@/components/public/published-page";
import { departmentDirectory, getPublishedPage } from "@/lib/cms/data";

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const home = await getPublishedPage("home", code);
  if (home) return pageMetadata(home);
  const [d] = await departmentDirectory(code);
  return { title: d?.name ?? "Department not found" };
}

/** The department's home page (slug "home") when it is published, otherwise an index of its published pages. */
export default async function DepartmentPage({ params }: Props) {
  const { code } = await params;
  const home = await getPublishedPage("home", code);
  if (home && home.department) {
    return <PublishedPageView page={home} crumbs={[{ label: "Departments", href: "/departments" }]} />;
  }
  const [dept] = await departmentDirectory(code);
  if (!dept) notFound();
  return (
    <div>
      <div className="border-b border-line bg-surface">
        <div className="mx-auto max-w-[76rem] px-4 py-8 sm:px-6 md:py-12">
          <p className="font-ui mb-3 text-sm text-muted">
            <Link href="/departments" className="hover:text-ink hover:underline">
              Departments
            </Link>
          </p>
          <h1 className="font-display text-3xl leading-tight font-bold text-ink md:text-5xl">{dept.name}</h1>
        </div>
      </div>
      <div className="mx-auto max-w-[76rem] px-4 py-8 sm:px-6">
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {dept.pages.map((p) => (
            <li key={p.id}>
              <Link href={p.href} className="font-display block rounded-[6px] border border-line bg-surface p-5 text-lg font-bold text-ink hover:border-rose hover:text-rose">
                {p.title}
              </Link>
            </li>
          ))}
        </ul>
        {dept.pages.length === 0 && <p className="text-muted">This department has no pages to show yet.</p>}
      </div>
    </div>
  );
}
