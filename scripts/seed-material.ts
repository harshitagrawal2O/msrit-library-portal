/**
 * Demo course packs for the seeded subjects (workstream C). Idempotent: a pack that already has items is left alone.
 * Files are small generated PDFs written into the data folder (LIBRARY_DATA_DIR), one pack per subject for the current
 * year and one archived pack from last year.
 */
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "../src/db";
import type { CoursePackSection } from "../src/db/schema";
import { shiftYear } from "../src/lib/packs/constants";
import { makePdf } from "../src/lib/packs/sample-pdf";
import { ensurePack } from "../src/lib/packs/write";
import { currentAcademicYear } from "../src/lib/settings";
import { dirs, storeBuffer } from "../src/lib/storage";

type Spec = {
  section: CoursePackSection;
  title: string;
  by: "librarian" | "asha" | "mohan" | "student";
  unit?: string;
  fileType?: string;
  visible?: boolean;
  usn?: string;
  showUsn?: boolean;
  lines?: string[];
};

const EMAIL = { librarian: "librarian@demo.test", asha: "staff.asha@demo.test", mohan: "staff.mohan@demo.test" } as const;

const PLANS: Record<string, { visibility: "public" | "campus" | "hidden"; description: string; items: Spec[] }> = {
  "21CS32": {
    visibility: "public",
    description: "Lecture notes, slides, practice assignments and past question papers for Data Structures and Applications.",
    items: [
      { section: "notes", title: "Module 1: Introduction to data structures", by: "asha", unit: "Unit 1", fileType: "notes" },
      { section: "notes", title: "Module 2: Stacks and queues", by: "asha", unit: "Unit 2", fileType: "notes" },
      { section: "notes", title: "Module 3 draft: Trees (not ready)", by: "asha", unit: "Unit 3", fileType: "notes", visible: false },
      { section: "ppt", title: "Linked lists, slide deck", by: "asha", unit: "Unit 3", fileType: "slides" },
      { section: "question_papers", title: "Question paper, December 2025", by: "librarian", fileType: "question_bank" },
      { section: "assignments", title: "Assignment 1: Arrays and pointers", by: "asha", unit: "Unit 1", fileType: "assignment" },
      { section: "model_answers", title: "Model answers for Assignment 1", by: "asha", unit: "Unit 1", fileType: "answer_key" },
      { section: "sample_answers", title: "Sample answer: Linked list assignment", by: "student", fileType: "student_work", usn: "1MS23CS041", showUsn: true },
      { section: "sample_answers", title: "Sample answer: Stack implementation", by: "student", fileType: "student_work", usn: "1MS23CS087", showUsn: false },
    ],
  },
  "21CS53": {
    visibility: "campus",
    description: "Database Management Systems material for the college network: SQL practice and normalisation notes.",
    items: [
      { section: "notes", title: "Relational model and SQL basics", by: "asha", unit: "Unit 1", fileType: "notes" },
      { section: "notes", title: "Normalisation worked examples", by: "asha", unit: "Unit 3", fileType: "notes" },
      { section: "ppt", title: "Transactions and concurrency, slides", by: "asha", unit: "Unit 4", fileType: "slides" },
      { section: "assignments", title: "SQL practice sheet", by: "librarian", fileType: "assignment" },
    ],
  },
  "21CS62": {
    visibility: "public",
    description: "Machine Learning notes and practice questions.",
    items: [
      { section: "notes", title: "Supervised learning overview", by: "mohan", unit: "Unit 1", fileType: "notes" },
      { section: "ppt", title: "Decision trees, slides", by: "mohan", unit: "Unit 2", fileType: "slides" },
      { section: "question_papers", title: "Model question paper", by: "mohan", fileType: "question_bank" },
    ],
  },
  "21IS42": {
    visibility: "campus",
    description: "Operating Systems study material for the college network.",
    items: [
      { section: "notes", title: "Process scheduling notes", by: "librarian", unit: "Unit 2", fileType: "notes" },
      { section: "question_papers", title: "Question paper, May 2025", by: "librarian", fileType: "question_bank" },
    ],
  },
};

export default async function seedMaterial() {
  const db = await getDb();
  const year = await currentAcademicYear();
  const users: Record<string, { id: string; name: string }> = {};
  for (const [k, email] of Object.entries(EMAIL)) {
    const [u] = await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(eq(schema.users.email, email)).limit(1);
    if (u) users[k] = u;
  }
  if (!users.librarian) {
    console.log("seed-material: demo users missing, run the main seed first");
    return;
  }

  async function fill(code: string, packYear: string, plan: (typeof PLANS)[string], archived: boolean) {
    const [subject] = await db.select().from(schema.subjects).where(and(eq(schema.subjects.code, code), isNull(schema.subjects.deletedAt))).limit(1);
    if (!subject) return;
    const { pack } = await ensurePack({ subjectId: subject.id, year: packYear, visibility: plan.visibility, description: plan.description });
    const existing = await db.select({ id: schema.coursePackItems.id }).from(schema.coursePackItems).where(eq(schema.coursePackItems.coursePackId, pack.id)).limit(1);
    if (existing.length) return;
    let n = 0;
    const perSection: Record<string, number> = {};
    for (const spec of plan.items) {
      const uploader = spec.by === "student" ? users.librarian : users[spec.by] ?? users.librarian;
      const pdf = makePdf(spec.title, [`${subject.name} (${subject.code})`, `Academic year ${packYear}`, spec.unit ?? "All units", "Sample file generated for the demo."]);
      const stored = await storeBuffer(dirs.coursePack(packYear, subject.code), `${spec.section.replace(/_/g, "-")}-demo${++n}`, "pdf", pdf);
      const [media] = await db
        .insert(schema.mediaFiles)
        .values({
          originalName: `${spec.title.replace(/[^A-Za-z0-9 ._-]+/g, "").trim().replace(/\s+/g, "-")}.pdf`,
          storedPath: stored.storedPath,
          mimeType: "application/pdf",
          sizeBytes: stored.sizeBytes,
          sha256: stored.sha256,
          uploadedBy: uploader.id,
          departmentId: subject.departmentId,
          kind: "coursepack",
          createdBy: uploader.id,
        })
        .returning();
      await db.insert(schema.coursePackItems).values({
        coursePackId: pack.id,
        section: spec.section,
        title: spec.title,
        order: (perSection[spec.section] = (perSection[spec.section] ?? -1) + 1),
        mediaFileId: media.id,
        source: spec.by === "student" ? "submission" : spec.by === "librarian" ? "librarian" : "staff",
        visible: spec.visible ?? true,
        unit: spec.unit ?? null,
        fileType: spec.fileType ?? null,
        usn: spec.usn ?? null,
        showUsn: spec.showUsn ?? false,
        createdBy: uploader.id,
      });
    }
    if (archived) await db.update(schema.coursePacks).set({ archived: true }).where(eq(schema.coursePacks.id, pack.id));
    console.log(`seed-material: ${code} ${packYear}${archived ? " (archived)" : ""} with ${plan.items.length} files`);
  }

  for (const [code, plan] of Object.entries(PLANS)) await fill(code, year, plan, false);

  // one archived pack from last year, with the staff who taught it
  const last = shiftYear(year, -1);
  await fill(
    "21CS32",
    last,
    {
      visibility: "public",
      description: `The ${last} edition of Data Structures and Applications material, kept for reference.`,
      items: [
        { section: "notes", title: `Notes ${last}: Stacks, queues and lists`, by: "asha", unit: "Unit 1", fileType: "notes" },
        { section: "question_papers", title: `Question paper ${last}`, by: "librarian", fileType: "question_bank" },
        { section: "assignments", title: `Assignment set ${last}`, by: "asha", fileType: "assignment" },
      ],
    },
    true,
  );
  const [ds] = await db.select({ id: schema.subjects.id }).from(schema.subjects).where(eq(schema.subjects.code, "21CS32")).limit(1);
  if (ds && users.asha) await db.insert(schema.staffAssignments).values({ userId: users.asha.id, subjectId: ds.id, academicYear: last }).onConflictDoNothing();
}
