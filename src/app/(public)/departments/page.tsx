import type { Metadata } from "next";
import Link from "next/link";
import { departmentDirectory } from "@/lib/cms/data";

export const metadata: Metadata = {
  title: "Departments",
  description: "Library pages of the departments: syllabus, question papers and department news.",
};

export default async function DepartmentsIndex() {
  const depts = await departmentDirectory();
  return (
    <div>
      <div className="border-b border-line bg-surface">
        <div className="mx-auto max-w-[76rem] px-4 py-8 sm:px-6 md:py-12">
          <h1 className="font-display text-3xl leading-tight font-bold text-ink md:text-5xl">Departments</h1>
          <p className="mt-3 max-w-2xl text-muted">Each department keeps its own pages here, such as syllabus, question papers and notices.</p>
        </div>
      </div>
      <div className="mx-auto max-w-[76rem] px-4 py-8 sm:px-6">
        {depts.length === 0 ? (
          <p className="rounded-[6px] border border-dashed border-line-strong bg-surface p-6 text-muted">No department has published a page yet.</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {depts.map((d) => (
              <li key={d.id} className="flex flex-col rounded-[6px] border border-line bg-surface p-5">
                <h2 className="font-display text-xl font-bold text-ink">
                  <Link href={d.href} className="hover:text-rose hover:underline">
                    {d.name}
                  </Link>
                </h2>
                {d.pages.length > 0 && (
                  <ul className="mt-3 space-y-1 border-t border-line pt-3">
                    {d.pages.slice(0, 6).map((p) => (
                      <li key={p.id}>
                        <Link href={p.href} className="inline-flex min-h-8 items-center text-[0.95rem] text-rose hover:underline">
                          {p.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
