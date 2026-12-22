import { PageHeading } from "@/components/ui";
import { DepartmentTabs } from "@/components/accounts/shared";
import { StaffManager } from "@/components/accounts/staff-manager";
import { requireLibrarianDept } from "@/lib/accounts/page-guards";

export const metadata = { title: "Department staff" };

export default async function LibrarianDeptStaff({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { dept } = await requireLibrarianDept(id);
  return (
    <>
      <PageHeading title="Staff logins" lead="Staff of any department. Adding an email that already has a staff login puts that person in this department too (shared faculty)." />
      <DepartmentTabs deptId={dept.id} active="staff" />
      <StaffManager dept={dept} isLibrarian />
    </>
  );
}
