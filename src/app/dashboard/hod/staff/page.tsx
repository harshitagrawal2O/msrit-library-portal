import { PageHeading } from "@/components/ui";
import { StaffManager } from "@/components/accounts/staff-manager";
import { requireHod } from "@/lib/accounts/page-guards";

export const metadata = { title: "Staff logins" };

export default async function HodStaff() {
  const { dept } = await requireHod();
  return (
    <>
      <PageHeading title="Staff logins" lead={`Create logins for the teachers of ${dept.name} and choose the subjects each one teaches.`} />
      <StaffManager dept={dept} isLibrarian={false} />
    </>
  );
}
