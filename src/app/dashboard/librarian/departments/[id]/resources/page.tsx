import { PageHeading } from "@/components/ui";
import { DepartmentTabs, QueryNotice, firstParam } from "@/components/accounts/shared";
import { ResourcesManager } from "@/components/accounts/resources-manager";
import { requireLibrarianDept } from "@/lib/accounts/page-guards";

export const metadata = { title: "Department files" };

export default async function LibrarianDeptResources({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const { dept } = await requireLibrarianDept(id);
  const sp = await searchParams;
  return (
    <>
      <PageHeading title="Syllabus and copies" lead="Add or change files for any department." />
      <DepartmentTabs deptId={dept.id} active="resources" />
      <QueryNotice tone={firstParam(sp.tone)} notice={firstParam(sp.notice)} />
      <ResourcesManager dept={dept} back={`/dashboard/librarian/departments/${dept.id}/resources`} />
    </>
  );
}
