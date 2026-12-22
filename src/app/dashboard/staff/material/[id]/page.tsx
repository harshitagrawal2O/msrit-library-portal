import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert, PageHeading, Tag } from "@/components/ui";
import { PackManager } from "@/components/packs/pack-manager";
import { VisibilityTag } from "@/components/packs/pack-views";
import { COURSE_PACK_SECTIONS } from "@/db/schema";
import { ensure, requireRole } from "@/lib/auth/guards";
import { loadPack, packRights } from "@/lib/packs/access";
import { SECTION_HELP, SECTION_LABEL, STAFF_SECTIONS, VISIBILITY_HELP } from "@/lib/packs/constants";
import { packItems } from "@/lib/packs/queries";
import { getSetting } from "@/lib/settings";

export const metadata = { title: "Study material" };

export default async function StaffPackPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireRole(["staff"]);
  const { id } = await params;
  const rec = await loadPack(id);
  if (!rec) notFound();
  const rights = await packRights(actor, rec);
  // someone else's subject: a real 403, never a peek at the data
  ensure(rights.view && rights.assigned);
  const [items, allowedTypes, maxMb] = await Promise.all([packItems(rec.pack.id), getSetting("upload.allowedTypes"), getSetting("upload.maxMb")]);
  const { pack, subject, department } = rec;

  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/dashboard/staff/material" className="text-sky underline">
          All my subjects
        </Link>
      </p>
      <PageHeading title={pack.title} lead={`${subject.code} · ${department.code} · Semester ${subject.semester} · ${pack.academicYear}`} />
      <div className="mb-3 flex flex-wrap gap-2">
        <VisibilityTag visibility={pack.visibility} />
        {pack.archived && <Tag tone="neutral">Archived, read only</Tag>}
      </div>
      <p className="mb-5 max-w-2xl text-sm text-muted">
        {VISIBILITY_HELP[pack.visibility]} The library decides this setting. Hidden files stay in your list but readers cannot see them.
      </p>
      {pack.archived && <Alert tone="warn" className="mb-5">This pack is archived for {pack.academicYear}. You can look at the files but not change them.</Alert>}
      {!pack.archived && !rights.edit && <Alert tone="warn" className="mb-5">This pack belongs to an earlier year, so it is read only.</Alert>}

      <PackManager
        packId={pack.id}
        canEdit={rights.edit}
        mode="staff"
        allowedTypes={allowedTypes}
        maxMb={maxMb}
        sections={COURSE_PACK_SECTIONS.map((key) => ({
          key,
          label: SECTION_LABEL[key],
          help: SECTION_HELP[key],
          canUpload: STAFF_SECTIONS.includes(key),
          items: items.filter((i) => i.section === key),
        }))}
      />
    </>
  );
}
