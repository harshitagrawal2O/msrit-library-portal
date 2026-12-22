"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { assignedSubjectIds, ensure, getActor } from "@/lib/auth/guards";
import { requestCode } from "@/lib/ids";
import { can } from "@/lib/permissions";
import { requestMeta } from "@/lib/request-meta";
import { currentAcademicYear } from "@/lib/settings";
import { HARD_MAX_FILES, HARD_MAX_MB, parseIstInput, SELECTABLE_TYPES } from "./config";
import { enrolledUsns, getRequestById } from "./queries";
import { mergeParses, parseUsns, type UsnParse } from "./usn-import";

export type UsnReport = { valid: number; invalid: string[]; duplicates: string[]; skippedHeader?: string };
export type ActionResult = {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
  report?: UsnReport;
  id?: string;
  code?: string;
  message?: string;
};

async function staffActor() {
  const actor = await getActor();
  ensure(!!actor && actor.role === "staff");
  return actor;
}

const typeSet = new Set(SELECTABLE_TYPES.map((t) => t.ext));

const Rules = z.object({
  title: z.string().trim().min(3, "Give the request a title (at least 3 letters).").max(160, "Keep the title under 160 characters."),
  questionText: z.string().trim().max(10000, "The question is too long (10,000 characters at most).").default(""),
  dueAt: z.string().min(1, "Choose a due date and time."),
  latePolicy: z.enum(["block", "accept_late"]),
  allowedTypes: z
    .array(z.string())
    .min(1, "Allow at least one file type.")
    .refine((a) => a.every((t) => typeSet.has(t)), "Unknown file type."),
  maxSizeMb: z.coerce.number().int("Use a whole number of MB.").min(1, "At least 1 MB.").max(HARD_MAX_MB, `At most ${HARD_MAX_MB} MB.`),
  maxFiles: z.coerce.number().int("Use a whole number.").min(1, "At least 1 file.").max(HARD_MAX_FILES, `At most ${HARD_MAX_FILES} files.`),
});

const fieldErrorsOf = (err: z.ZodError): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const i of err.issues) {
    const k = String(i.path[0] ?? "form");
    if (!out[k]) out[k] = i.message;
  }
  return out;
};

const Usns = z.object({ pasteText: z.string().max(200_000).default(""), csvText: z.string().max(1_000_000).default("") });

async function collectUsns(input: { pasteText: string; csvText: string }, copyFrom: { requestId: string; subjectId: string } | null, actorId: string) {
  const parts: UsnParse[] = [];
  if (input.pasteText.trim()) parts.push(await parseUsns(input.pasteText, "paste"));
  if (input.csvText.trim()) parts.push(await parseUsns(input.csvText, "csv"));
  let copied: string[] = [];
  if (copyFrom) {
    const src = await getRequestById(copyFrom.requestId);
    // only a request of the same staff member and the same subject can be copied from
    ensure(!!src && src.req.staffId === actorId && src.req.subjectId === copyFrom.subjectId);
    copied = await enrolledUsns(src.req.id);
  }
  const merged = mergeParses(parts, copied);
  return merged;
}

const reportOf = (p: UsnParse): UsnReport => ({ valid: p.valid.length, invalid: p.invalid, duplicates: p.duplicates, skippedHeader: p.skippedHeader });

async function insertEnrollments(requestId: string, usns: string[], actorId: string) {
  const db = await getDb();
  for (let i = 0; i < usns.length; i += 500) {
    await db
      .insert(schema.enrollments)
      .values(usns.slice(i, i + 500).map((usn) => ({ requestId, usn, createdBy: actorId })))
      .onConflictDoNothing();
  }
}

// ── create ───────────────────────────────────────────────────

const CreateInput = Rules.extend({
  subjectId: z.string().uuid("Choose a subject."),
  copyFrom: z.string().uuid().nullable().optional(),
  intent: z.enum(["check", "create"]),
}).and(Usns);

export async function createRequestAction(raw: unknown): Promise<ActionResult> {
  const actor = await staffActor();
  const parsed = CreateInput.safeParse(raw);
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;

  const year = await currentAcademicYear();
  const assigned = await assignedSubjectIds(actor.id, year);
  ensure(can.createRequest(actor, assigned.has(v.subjectId)));

  const due = parseIstInput(v.dueAt);
  if (!due) return { error: "Please fix the highlighted fields.", fieldErrors: { dueAt: "Choose a valid due date and time." } };
  if (v.intent === "create" && due.getTime() <= Date.now() && v.latePolicy === "block") {
    return { error: "Please fix the highlighted fields.", fieldErrors: { dueAt: "The due time is already past. Choose a time in the future." } };
  }

  const usns = await collectUsns(v, v.copyFrom ? { requestId: v.copyFrom, subjectId: v.subjectId } : null, actor.id);
  const report = reportOf(usns);
  if (usns.invalid.length) {
    return { error: `${usns.invalid.length} entr${usns.invalid.length === 1 ? "y is" : "ies are"} not valid USNs. Fix or remove them, then try again.`, report, fieldErrors: { usns: "Fix the entries listed below." } };
  }
  if (!usns.valid.length) return { error: "Add at least one USN so students can submit.", report, fieldErrors: { usns: "Paste a list, upload a CSV or copy from an earlier request." } };
  if (v.intent === "check") return { ok: true, report, message: `${usns.valid.length} USN${usns.valid.length === 1 ? "" : "s"} ready.` };

  const db = await getDb();
  let created: typeof schema.submissionRequests.$inferSelect | undefined;
  for (let i = 0; i < 5 && !created; i++) {
    const [row] = await db
      .insert(schema.submissionRequests)
      .values({
        subjectId: v.subjectId,
        staffId: actor.id,
        code: requestCode(),
        title: v.title,
        questionText: v.questionText,
        dueAt: due,
        latePolicy: v.latePolicy,
        allowedTypes: v.allowedTypes,
        maxSizeMb: v.maxSizeMb,
        maxFiles: v.maxFiles,
        academicYear: year,
        createdBy: actor.id,
      })
      .onConflictDoNothing({ target: schema.submissionRequests.code })
      .returning();
    created = row;
  }
  if (!created) return { error: "Could not create a link code. Please try again." };
  await insertEnrollments(created.id, usns.valid, actor.id);
  const [subject] = await db.select({ d: schema.subjects.departmentId }).from(schema.subjects).where(eq(schema.subjects.id, v.subjectId));
  await audit({
    actor,
    action: "request.create",
    targetType: "submission_request",
    targetId: created.id,
    departmentId: subject?.d,
    ip: (await requestMeta()).ip,
    details: { code: created.code, title: v.title, enrolled: usns.valid.length, duplicatesMerged: usns.duplicates.length },
  });
  revalidatePath("/dashboard/staff/requests");
  return { ok: true, id: created.id, code: created.code, report };
}

// ── edit, close, reopen ──────────────────────────────────────

async function ownedRequest(id: string) {
  const actor = await staffActor();
  const full = await getRequestById(id);
  if (!full) notFound();
  ensure(can.editRequest(actor, { staffId: full.req.staffId }));
  return { actor, full };
}

const EditInput = z.object({
  id: z.string().uuid(),
  title: Rules.shape.title,
  questionText: Rules.shape.questionText,
  dueAt: z.string().min(1, "Choose a due date and time."),
});

export async function updateRequestAction(raw: unknown): Promise<ActionResult> {
  const parsed = EditInput.safeParse(raw);
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fieldErrors: fieldErrorsOf(parsed.error) };
  const { actor, full } = await ownedRequest(parsed.data.id);
  if (full.req.status !== "open") return { error: "This request is closed, so it can no longer be edited." };
  const due = parseIstInput(parsed.data.dueAt);
  if (!due) return { error: "Please fix the highlighted fields.", fieldErrors: { dueAt: "Choose a valid due date and time." } };
  if (due.getTime() <= Date.now() && full.req.latePolicy === "block") {
    return { error: "Please fix the highlighted fields.", fieldErrors: { dueAt: "The due time is already past. Choose a time in the future, or close the request." } };
  }
  const db = await getDb();
  await db
    .update(schema.submissionRequests)
    .set({ title: parsed.data.title, questionText: parsed.data.questionText, dueAt: due })
    .where(and(eq(schema.submissionRequests.id, full.req.id), eq(schema.submissionRequests.status, "open")));
  await audit({
    actor,
    action: "request.update",
    targetType: "submission_request",
    targetId: full.req.id,
    departmentId: full.dept.id,
    ip: (await requestMeta()).ip,
    details: {
      title: full.req.title !== parsed.data.title ? { from: full.req.title, to: parsed.data.title } : undefined,
      questionChanged: full.req.questionText !== parsed.data.questionText || undefined,
      dueAt: full.req.dueAt.getTime() !== due.getTime() ? { from: full.req.dueAt.toISOString(), to: due.toISOString() } : undefined,
    },
  });
  revalidatePath(`/dashboard/staff/requests/${full.req.id}`);
  return { ok: true, message: "Saved. Students will see the latest question and deadline." };
}

export async function closeRequestAction(id: string): Promise<ActionResult> {
  const { actor, full } = await ownedRequest(String(id));
  if (full.req.status === "closed") return { ok: true, message: "This request is already closed." };
  const db = await getDb();
  await db
    .update(schema.submissionRequests)
    .set({ status: "closed", closedAt: new Date(), closedReason: "manual" })
    .where(and(eq(schema.submissionRequests.id, full.req.id), eq(schema.submissionRequests.status, "open")));
  await audit({ actor, action: "request.close", targetType: "submission_request", targetId: full.req.id, departmentId: full.dept.id, ip: (await requestMeta()).ip, details: { reason: "manual", code: full.req.code } });
  revalidatePath(`/dashboard/staff/requests/${full.req.id}`);
  revalidatePath("/dashboard/staff/requests");
  return { ok: true, message: "Closed. Students can no longer submit, and the request is now in the librarian's archive." };
}

export async function reopenRequestAction(id: string): Promise<ActionResult> {
  const { actor, full } = await ownedRequest(String(id));
  if (full.req.status === "open") return { ok: true };
  if (full.req.closedReason !== "manual") return { error: "This request closed itself at its deadline and cannot be reopened." };
  if (full.req.latePolicy === "block" && full.req.dueAt.getTime() <= Date.now()) return { error: "The deadline has passed, so this request cannot be reopened." };
  const db = await getDb();
  await db.update(schema.submissionRequests).set({ status: "open", closedAt: null, closedReason: null }).where(eq(schema.submissionRequests.id, full.req.id));
  await audit({ actor, action: "request.reopen", targetType: "submission_request", targetId: full.req.id, departmentId: full.dept.id, ip: (await requestMeta()).ip, details: { code: full.req.code } });
  revalidatePath(`/dashboard/staff/requests/${full.req.id}`);
  revalidatePath("/dashboard/staff/requests");
  return { ok: true, message: "Reopened." };
}

// ── enrolled USNs ────────────────────────────────────────────

const AddInput = z.object({ id: z.string().uuid() }).and(Usns);

export async function addUsnsAction(raw: unknown): Promise<ActionResult> {
  const parsed = AddInput.safeParse(raw);
  if (!parsed.success) return { error: "Paste at least one USN." };
  const { actor, full } = await ownedRequest(parsed.data.id);
  if (full.req.status !== "open") return { error: "This request is closed, so its list can no longer change." };
  const usns = await collectUsns(parsed.data, null, actor.id);
  const report = reportOf(usns);
  if (usns.invalid.length) return { error: `${usns.invalid.length} entr${usns.invalid.length === 1 ? "y is" : "ies are"} not valid USNs. Fix or remove them, then try again.`, report };
  if (!usns.valid.length) return { error: "Paste at least one USN.", report };
  const have = new Set(await enrolledUsns(full.req.id));
  const fresh = usns.valid.filter((u) => !have.has(u));
  const already = usns.valid.filter((u) => have.has(u));
  await insertEnrollments(full.req.id, fresh, actor.id);
  await audit({ actor, action: "request.enroll.add", targetType: "submission_request", targetId: full.req.id, departmentId: full.dept.id, ip: (await requestMeta()).ip, details: { added: fresh.length, alreadyEnrolled: already.length, usns: fresh.slice(0, 50) } });
  revalidatePath(`/dashboard/staff/requests/${full.req.id}`);
  return {
    ok: true,
    report: { ...report, duplicates: [...new Set([...report.duplicates, ...already])] },
    message: `Added ${fresh.length} USN${fresh.length === 1 ? "" : "s"}.${already.length ? ` ${already.length} already on the list.` : ""}`,
  };
}

export async function removeUsnAction(raw: { id: string; usn: string }): Promise<ActionResult> {
  const parsed = z.object({ id: z.string().uuid(), usn: z.string().min(3).max(30) }).safeParse(raw);
  if (!parsed.success) return { error: "That USN was not understood." };
  const { actor, full } = await ownedRequest(parsed.data.id);
  if (full.req.status !== "open") return { error: "This request is closed, so its list can no longer change." };
  const db = await getDb();
  const rows = await db
    .delete(schema.enrollments)
    .where(and(eq(schema.enrollments.requestId, full.req.id), eq(schema.enrollments.usn, parsed.data.usn)))
    .returning({ id: schema.enrollments.id });
  if (!rows.length) return { error: "That USN is not on the list." };
  await audit({ actor, action: "request.enroll.remove", targetType: "submission_request", targetId: full.req.id, departmentId: full.dept.id, ip: (await requestMeta()).ip, details: { usn: parsed.data.usn } });
  revalidatePath(`/dashboard/staff/requests/${full.req.id}`);
  return { ok: true, message: `${parsed.data.usn} removed. Anything already submitted is kept.` };
}

export async function removeQuestionFileAction(raw: { id: string; mediaId: string }): Promise<ActionResult> {
  const parsed = z.object({ id: z.string().uuid(), mediaId: z.string().uuid() }).safeParse(raw);
  if (!parsed.success) return { error: "That file was not understood." };
  const { actor, full } = await ownedRequest(parsed.data.id);
  if (full.req.status !== "open") return { error: "This request is closed, so its question can no longer change." };
  const db = await getDb();
  const link = await db
    .select({ id: schema.questionFiles.id })
    .from(schema.questionFiles)
    .where(and(eq(schema.questionFiles.requestId, full.req.id), eq(schema.questionFiles.mediaFileId, parsed.data.mediaId)));
  if (!link.length) return { error: "That file is not part of this request." };
  await db.delete(schema.questionFiles).where(eq(schema.questionFiles.id, link[0].id));
  // the file stays on disk (never deleted by the app); the media row is soft-deleted so it no longer shows
  await db.update(schema.mediaFiles).set({ deletedAt: new Date() }).where(and(eq(schema.mediaFiles.id, parsed.data.mediaId), isNull(schema.mediaFiles.deletedAt)));
  await audit({ actor, action: "request.question_file.remove", targetType: "submission_request", targetId: full.req.id, departmentId: full.dept.id, ip: (await requestMeta()).ip, details: { mediaId: parsed.data.mediaId } });
  revalidatePath(`/dashboard/staff/requests/${full.req.id}`);
  return { ok: true, message: "Question file removed." };
}
