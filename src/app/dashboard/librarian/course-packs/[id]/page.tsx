import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert, Card, PageHeading, Tag } from "@/components/ui";
import { PackSettingsForm } from "@/components/packs/pack-forms";
import { PackManager } from "@/components/packs/pack-manager";
import { VisibilityTag } from "@/components/packs/pack-views";
import { ensure, requireActor } from "@/lib/auth/guards";
import { loadPack, packRights } from "@/lib/packs/access";
import { SECTION_HELP, SECTION_LABEL } from "@/lib/packs/constants";
import { packItems } from "@/lib/packs/queries";
import { can } from "@/lib/permissions";
import { getSetting } from "@/lib/settings";
import { COURSE_PACK_SECTIONS } from "@/db/schema";

export const metadata = { title: "Course pack" };

export default async function LibrarianPackPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  ensure(can.manageCoursePacks(actor));
  const { id } = await params;
  const rec = await loadPack(id);
  if (!rec) notFound();
  const rights = await packRights(actor, rec);
  ensure(rights.view);
  const [items, allowedTypes, maxMb] = await Promise.all([packItems(rec.pack.id), getSetting("upload.allowedTypes"), getSetting("upload.maxMb")]);
  const { pack, subject, department } = rec;

  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/dashboard/librarian/course-packs" className="text-sky underline">
          All course packs
        </Link>
      </p>
      <PageHeading title={pack.title} lead={`${subject.code} · ${department.name} · Semester ${subject.semester} · ${pack.academicYear}`}>
        <Link href={`/course-packs/${pack.id}`} className="font-ui inline-flex min-h-10 items-center justify-center rounded-[4px] border border-line-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-paper-2">
          See the public page
        </Link>
      </PageHeading>
      <div className="mb-5 flex flex-wrap gap-2">
        <VisibilityTag visibility={pack.visibility} />
        {pack.archived && <Tag tone="neutral">Archived, read only</Tag>}
      </div>
      {pack.archived && <Alert tone="warn" className="mb-5">This pack is archived. Nobody can add, replace, hide or remove files until you restore it under Pack settings.</Alert>}

      <PackManager
        packId={pack.id}
        canEdit={rights.edit}
        mode="librarian"
        allowedTypes={allowedTypes}
        maxMb={maxMb}
        sections={COURSE_PACK_SECTIONS.map((key) => ({
          key,
          label: SECTION_LABEL[key],
          help: SECTION_HELP[key],
          canUpload: true,
          items: items.filter((i) => i.section === key),
        }))}
      />

      <Card className="mt-8">
        <h2 className="font-display mb-3 text-xl font-bold text-ink">Pack settings</h2>
        <PackSettingsForm pack={{ id: pack.id, title: pack.title, description: pack.description ?? "", visibility: pack.visibility, archived: pack.archived, academicYear: pack.academicYear }} />
      </Card>
    </>
  );
}
