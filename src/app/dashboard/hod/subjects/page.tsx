import { PageHeading } from "@/components/ui";
import { SubjectsManager } from "@/components/accounts/subjects-manager";
import { requireHod } from "@/lib/accounts/page-guards";

export const metadata = { title: "Subjects" };

export default async function HodSubjects() {
  const { dept } = await requireHod();
  return (
    <>
      <PageHeading title="Subjects" lead={`The subject list of ${dept.name}. Staff are assigned to these subjects.`} />
      <SubjectsManager dept={dept} />
    </>
  );
}
