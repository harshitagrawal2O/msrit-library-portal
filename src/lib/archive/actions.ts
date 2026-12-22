"use server";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { COURSE_PACK_SECTIONS } from "@/db/schema";
import { audit } from "@/lib/audit";
import { ensure, requireRole } from "@/lib/auth/guards";
import { getRequestTracker } from "@/lib/classroom/queries";
import { addItemToPack, getOrCreatePackForSubject } from "@/lib/packs";
import { can } from "@/lib/permissions";
import { currentAcademicYear } from "@/lib/settings";

const input = z.object({
  requestId: z.string().uuid(),
  packId: z.string().min(1),
  section: z.enum(COURSE_PACK_SECTIONS),
  usnMode: z.enum(["show", "hide"]),
  scope: z.enum(["selected", "all"]),
  usns: z.array(z.string().max(20)).max(2000),
});

/**
 * LIB-6: add student submissions of a closed request to a course pack section.
 * The files to copy are taken from the database (each chosen USN's newest version), never from the form.
 */
export async function addToPackAction(formData: FormData): Promise<void> {
  const actor = await requireRole(["librarian", "super_admin"]);
  ensure(can.addSubmissionsToPack(actor));
  const parsed = input.safeParse({
    requestId: formData.get("requestId"),
    packId: formData.get("packId"),
    section: formData.get("section"),
    usnMode: formData.get("usnMode"),
    scope: formData.get("scope"),
    usns: formData.getAll("usn").map(String),
  });
  const back = (q: string) => redirect(`/dashboard/librarian/archive/${String(formData.get("requestId"))}?${q}`);
  if (!parsed.success) return back("error=Choose a pack, a section and whether to show USNs.");
  const v = parsed.data;

  const t = await getRequestTracker(v.requestId);
  if (!t) return back("error=Request not found.");
  // The archive holds closed requests only (can.viewRequest for a librarian).
  ensure(can.viewRequest(actor, { staffId: t.request.req.staffId, status: t.request.req.status }, t.request.dept.id));

  const wanted = new Set(v.usns);
  const rows = t.rows.filter((r) => r.versions.length > 0 && (v.scope === "all" || wanted.has(r.usn)));
  if (rows.length === 0) return back("error=Select at least one submission.");

  const db = await getDb();
  let packId = v.packId;
  if (packId === "new") {
    const year = await currentAcademicYear();
    packId = (await getOrCreatePackForSubject(t.request.subject.id, year, { actor, visibility: "campus" })).id;
  } else {
    z.string().uuid().parse(packId);
  }
  const [pack] = await db.select().from(schema.coursePacks).where(and(eq(schema.coursePacks.id, packId), isNull(schema.coursePacks.deletedAt))).limit(1);
  if (!pack) return back("error=Course pack not found.");
  if (pack.archived) return back("error=That course pack is archived. Choose a current one.");
  if (pack.subjectId !== t.request.subject.id) return back("error=That pack belongs to a different subject.");

  const existing = await db
    .select({ submissionId: schema.coursePackItems.submissionId })
    .from(schema.coursePackItems)
    .where(
      and(
        eq(schema.coursePackItems.coursePackId, pack.id),
        isNull(schema.coursePackItems.deletedAt),
        inArray(schema.coursePackItems.submissionId, rows.map((r) => r.versions[0].submissionId)),
      ),
    );
  const already = new Set(existing.map((e) => e.submissionId));

  let added = 0;
  let skipped = 0;
  let n = 0;
  for (const r of rows) {
    const ver = r.versions[0];
    if (already.has(ver.submissionId)) {
      skipped++;
      continue;
    }
    n++;
    for (const [i, f] of ver.files.entries()) {
      const label = v.usnMode === "show" ? r.usn : `Student answer ${n}`;
      const title = ver.files.length > 1 ? `${label} (part ${i + 1})` : label;
      await addItemToPack({
        actor,
        packId: pack.id,
        section: v.section,
        title,
        mediaFileId: f.mediaId,
        source: "submission",
        submissionId: ver.submissionId,
        usn: r.usn,
        showUsn: v.usnMode === "show",
      });
    }
    added++;
  }
  await audit({
    actor,
    action: "archive.add_to_pack",
    targetType: "submission_request",
    targetId: v.requestId,
    departmentId: t.request.dept.id,
    details: { packId: pack.id, section: v.section, added, skipped, usnShown: v.usnMode === "show" },
  });
  return back(`added=${added}&skipped=${skipped}&pack=${pack.id}`);
}
