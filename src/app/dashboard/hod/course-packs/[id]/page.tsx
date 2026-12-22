import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert, PageHeading, Tag } from "@/components/ui";
import { PackFilesReadOnly, VisibilityTag } from "@/components/packs/pack-views";
import { ensure, requireRole } from "@/lib/auth/guards";
import { loadPack, packRights, packStaffNames } from "@/lib/packs/access";
import { packItems } from "@/lib/packs/queries";

export const metadata = { title: "Course pack" };

export default async function HodPackPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireRole(["hod"]);
  const { id } = await params;
  const rec = await loadPack(id);
  if (!rec) notFound();
  // a pack from another department is a 403 (can.viewCoursePack checks the department)
  ensure((await packRights(actor, rec)).view);
  const [items, staff] = await Promise.all([packItems(rec.pack.id), packStaffNames(rec.subject.id, rec.pack.academicYear)]);
  const { pack, subject } = rec;
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/dashboard/hod/course-packs" className="text-sky underline">
          All course packs
        </Link>
      </p>
      <PageHeading title={pack.title} lead={`${subject.code} · Semester ${subject.semester} · ${pack.academicYear} · Staff: ${staff.join(", ") || "none assigned"}`} />
      <div className="mb-5 flex flex-wrap gap-2">
        <VisibilityTag visibility={pack.visibility} />
        {pack.archived && <Tag tone="neutral">Archived</Tag>}
      </div>
      <Alert tone="info" className="mb-5">This is a read-only view. Staff and the library change the files. Ask the library if something needs to be fixed.</Alert>
      {pack.description && <p className="mb-5 max-w-2xl text-muted">{pack.description}</p>}
      <PackFilesReadOnly items={items} />
    </>
  );
}
