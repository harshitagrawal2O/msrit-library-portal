import { PageHeading } from "@/components/ui";
import { DepartmentTabs } from "@/components/accounts/shared";
import { SubjectsManager } from "@/components/accounts/subjects-manager";
import { requireLibrarianDept } from "@/lib/accounts/page-guards";

export const metadata = { title: "Department subjects" };

export default async function LibrarianDeptSubjects({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { dept } = await requireLibrarianDept(id);
  return (
    <>
      <PageHeading title="Subjects" lead="The subject list of any department." />
      <DepartmentTabs deptId={dept.id} active="subjects" />
      <SubjectsManager dept={dept} />
    </>
  );
}
