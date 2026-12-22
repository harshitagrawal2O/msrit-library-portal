"use server";

import { z } from "zod";
import { and, eq, isNull, ne } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { ensure } from "@/lib/auth/guards";
import { can } from "@/lib/permissions";
import { getSetting, setSetting } from "@/lib/settings";
import { actionContext, fail, parseForm } from "../action-utils";
import { refresh } from "../refresh";
import type { ActionResult } from "../result";

const YEAR = /^(\d{4})-(\d{2})$/;
const rolloverSchema = z.object({
  newYear: z.string().trim().regex(YEAR, "Write the new academic year like 2027-28."),
  confirm: z.string().trim(),
});

/**
 * PRD flow 5 / gap 10: archive last year's course packs, close open submission requests of earlier years, move the
 * current academic year forward. Safe to run again: the same year again changes nothing that is already done.
 */
export async function rolloverAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const { actor, ip } = await actionContext();
  ensure(can.manageCoursePacks(actor) && can.manageStorage(actor)); // librarian and super admin
  const p = parseForm(rolloverSchema, fd);
  if (!p.ok) return fail(p.error);
  const { newYear, confirm } = p.data;
  const m = YEAR.exec(newYear)!;
  if ((Number(m[1]) + 1) % 100 !== Number(m[2])) return fail("The academic year must run over two consecutive years, for example 2027-28.");
  const current = await getSetting("academic.currentYear");
  const cur = YEAR.exec(current);
  if (cur && Number(m[1]) < Number(cur[1])) return fail(`The new year cannot be earlier than the current year (${current}).`);
  if (confirm.toUpperCase() !== `START ${newYear}`) return fail(`To confirm, type exactly: START ${newYear}`);

  const db = await getDb();
  const result = await db.transaction(async (tx) => {
    const packs = await tx
      .update(schema.coursePacks)
      .set({ archived: true })
      .where(and(eq(schema.coursePacks.archived, false), ne(schema.coursePacks.academicYear, newYear), isNull(schema.coursePacks.deletedAt)))
      .returning({ id: schema.coursePacks.id });
    const requests = await tx
      .update(schema.submissionRequests)
      .set({ status: "closed", closedAt: new Date(), closedReason: "manual" })
      .where(and(eq(schema.submissionRequests.status, "open"), ne(schema.submissionRequests.academicYear, newYear), isNull(schema.submissionRequests.deletedAt)))
      .returning({ id: schema.submissionRequests.id });
    return { packs: packs.length, requests: requests.length };
  });
  await setSetting("academic.currentYear", newYear, actor.id);
  await audit({
    actor,
    action: "academic_year.rollover",
    targetType: "settings",
    targetId: "academic.currentYear",
    details: { from: current, to: newYear, packsArchived: result.packs, requestsClosed: result.requests },
    ip,
  });
  refresh();
  if (current === newYear && !result.packs && !result.requests) return { ok: `The academic year is already ${newYear} and nothing was left to archive or close.` };
  return { ok: `Academic year is now ${newYear}. ${result.packs} course pack(s) archived and ${result.requests} open submission request(s) closed.` };
}
