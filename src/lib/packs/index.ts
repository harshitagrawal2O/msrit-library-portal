import "server-only";
import { z } from "zod";
import { COURSE_PACK_SECTIONS } from "@/db/schema";
import { audit } from "@/lib/audit";
import { ensure } from "@/lib/auth/guards";
import { can, type Actor } from "@/lib/permissions";
import { loadPack, packRights, type PackRow } from "./access";
import { copyIntoPack } from "./intake";
import { listPackRows, type PackListRow } from "./queries";
import { ensurePack, insertItem } from "./write";
import { getDb, schema } from "@/db";
import { eq } from "drizzle-orm";

/** Public exports of the course pack module for other workstreams (the librarian archive uses addItemToPack). */
export { ipInAnyCidr, ipInCidr } from "./cidr";
export type { PackListRow } from "./queries";

/**
 * Add a file to a course pack section. The file record is COPIED into the pack's storage folder as a new media row; the
 * original (for example a student submission) is never moved or changed. Audited as item.add.
 *  - source "submission": only a librarian (can.addSubmissionsToPack); give submissionId and the student's usn, and set showUsn
 *    only when the librarian chose to show it (default hidden).
 *  - source "librarian" or "staff": the actor must be allowed to edit that pack (librarian, or assigned staff for the current year).
 * Throws when the pack is archived or the actor has no right (a 403 for page and action callers).
 */
export async function addItemToPack(opts: {
  actor: Actor;
  packId: string;
  section: (typeof COURSE_PACK_SECTIONS)[number];
  title: string;
  mediaFileId: string;
  source: "librarian" | "staff" | "submission";
  submissionId?: string;
  usn?: string;
  showUsn?: boolean;
}): Promise<{ itemId: string; mediaFileId: string }> {
  const input = z
    .object({
      packId: z.string().uuid(),
      section: z.enum(COURSE_PACK_SECTIONS),
      title: z.string().trim().min(1).max(200),
      mediaFileId: z.string().uuid(),
      source: z.enum(["librarian", "staff", "submission"]),
      submissionId: z.string().uuid().optional(),
      usn: z.string().trim().min(1).max(20).optional(),
      showUsn: z.boolean().optional(),
    })
    .parse(opts);
  const rec = await loadPack(input.packId);
  if (!rec) throw new Error("Course pack not found");
  if (rec.pack.archived) throw new Error("This course pack is archived and cannot be changed.");
  if (input.source === "submission") ensure(can.addSubmissionsToPack(opts.actor));
  else ensure((await packRights(opts.actor, rec)).edit);

  const db = await getDb();
  const [source] = await db.select().from(schema.mediaFiles).where(eq(schema.mediaFiles.id, input.mediaFileId)).limit(1);
  if (!source || source.deletedAt) throw new Error("File not found");

  const media = await copyIntoPack({ source, rec, section: input.section, actor: opts.actor });
  const item = await insertItem({
    actor: opts.actor,
    rec,
    section: input.section,
    title: input.title,
    media,
    source: input.source,
    submissionId: input.submissionId,
    usn: input.usn ?? null,
    showUsn: input.showUsn ?? false,
  });
  await audit({
    actor: opts.actor,
    action: "item.add",
    targetType: "course_pack_item",
    targetId: item.id,
    departmentId: rec.department.id,
    details: { pack: rec.pack.id, section: input.section, source: input.source, copiedFromMedia: source.id, showUsn: input.showUsn ?? false },
  });
  return { itemId: item.id, mediaFileId: media.id };
}

/**
 * The pack for a subject and academic year, created empty when there is none (title = subject name, visibility campus unless given).
 * No permission check: callers decide who may create (see actions.ts). Pass `actor` to write the pack.create audit row.
 */
export async function getOrCreatePackForSubject(
  subjectId: string,
  year: string,
  opts: { actor?: Actor; visibility?: "public" | "campus" | "hidden"; title?: string } = {},
): Promise<PackRow> {
  return (await ensurePack({ subjectId, year, actor: opts.actor, visibility: opts.visibility, title: opts.title })).pack;
}

/** Every pack of a subject (all years, newest first) with file counts. */
export async function listPacksForSubject(subjectId: string): Promise<PackListRow[]> {
  return listPackRows({ subjectIds: [subjectId] });
}
