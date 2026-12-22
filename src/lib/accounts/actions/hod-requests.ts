"use server";

import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { ensure } from "@/lib/auth/guards";
import { sendMail } from "@/lib/mailer";
import { can } from "@/lib/permissions";
import { actionContext, fail, parseForm } from "../action-utils";
import { hodOf } from "../queries";
import { refresh } from "../refresh";
import type { ActionResult } from "../result";

const STATUS_LABEL = { open: "Open", in_progress: "In progress", done: "Done" } as const;

const updateSchema = z.object({
  id: z.uuid({ error: "Unknown request." }),
  status: z.enum(["open", "in_progress", "done"], { error: "Choose a status." }),
  reply: z.string().trim().max(5000, "The reply is too long (5000 letters at most).").optional(),
});

/** LIB-7: set the status and write or change the reply. The department's HOD is emailed when something changed (NOT-1). */
export async function updateHodRequestAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const { actor, ip } = await actionContext();
  ensure(can.manageHodRequests(actor));
  const p = parseForm(updateSchema, fd);
  if (!p.ok) return fail(p.error);
  const db = await getDb();
  const [req] = await db.select().from(schema.hodRequests).where(eq(schema.hodRequests.id, p.data.id)).limit(1);
  if (!req || req.deletedAt) return fail("That request was not found.");
  const reply = p.data.reply || null;
  const statusChanged = req.status !== p.data.status;
  const replyChanged = (req.reply ?? null) !== reply;
  if (!statusChanged && !replyChanged) return { ok: "Nothing was changed." };
  await db.update(schema.hodRequests).set({ status: p.data.status, reply }).where(eq(schema.hodRequests.id, req.id));
  await audit({
    actor,
    action: "hod_request.update",
    targetType: "hod_request",
    targetId: req.id,
    departmentId: req.departmentId,
    details: { statusFrom: req.status, statusTo: p.data.status, replied: replyChanged, reply: reply?.slice(0, 300) ?? null },
    ip,
  });
  let note = "";
  const hod = await hodOf(req.departmentId);
  if (hod && hod.status !== "disabled") {
    try {
      await sendMail({
        to: hod.email,
        subject: `Your request to the library is now: ${STATUS_LABEL[p.data.status]}`,
        text: `Hello ${hod.name},\n\nYour request to the librarian is now "${STATUS_LABEL[p.data.status]}".\n${reply ? `\nReply from the librarian:\n${reply}\n` : ""}\nYou can see it under Requests to librarian in MSRIT Library.`,
      });
    } catch (e) {
      console.error("hod request mail failed", e);
      note = " The email to the head of department could not be sent.";
    }
  }
  refresh();
  return { ok: `Saved.${note}` };
}
