import { PageHeading } from "@/components/ui";
import { QueryNotice, firstParam } from "@/components/accounts/shared";
import { ResourcesManager } from "@/components/accounts/resources-manager";
import { requireHod } from "@/lib/accounts/page-guards";

export const metadata = { title: "Syllabus and copies" };

export default async function HodResources({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { dept } = await requireHod();
  const sp = await searchParams;
  return (
    <>
      <PageHeading title="Syllabus and copies" lead={`Files for ${dept.name}: syllabus, question papers, lab manuals. You choose who can open each file.`} />
      <QueryNotice tone={firstParam(sp.tone)} notice={firstParam(sp.notice)} />
      <ResourcesManager dept={dept} back="/dashboard/hod/resources" />
    </>
  );
}
