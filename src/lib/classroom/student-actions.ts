"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { requestMeta } from "@/lib/request-meta";
import { normalizeUsn } from "@/lib/usn";
import { guessLimited, logUpload } from "./limits";
import { getRequestByCode } from "./queries";
import { clearStudentSession, setStudentSession } from "./student-session";

export type UsnState = { error?: string } | undefined;

/** Step 1: the student types a USN. Enrolled: a signed cookie binds it to this code. Anything else: one generic message. */
export async function enterUsnAction(code: string, _prev: UsnState, form: FormData): Promise<UsnState> {
  const full = await getRequestByCode(String(code));
  if (!full) return { error: "This submission link was not found. Check the link with your teacher." };
  if (full.req.status === "closed") return { error: "This submission is closed and is not accepting files." };

  const meta = await requestMeta();
  const usn = normalizeUsn(String(form.get("usn") ?? ""));
  if (!usn) return { error: "Enter your USN." };
  if (usn.length > 20) return { error: "This USN isn't enrolled for this submission." };

  if (await guessLimited(meta)) return { error: "Too many tries. Please wait a few minutes, then try again." };

  const db = await getDb();
  const [row] = await db
    .select({ id: schema.enrollments.id })
    .from(schema.enrollments)
    .where(and(eq(schema.enrollments.requestId, full.req.id), eq(schema.enrollments.usn, usn)))
    .limit(1);
  if (!row) {
    // same message for a mistyped USN and an unenrolled one: nothing reveals which USNs exist
    await logUpload({ meta, kind: "usn_check", requestId: full.req.id, usn, fileName: "-", result: "rejected", reason: "not enrolled" });
    return { error: "This USN isn't enrolled for this submission." };
  }
  await logUpload({ meta, kind: "usn_check", requestId: full.req.id, usn, fileName: "-", result: "accepted" });
  await setStudentSession(usn, full.req.code);
  await audit({ actor: { name: usn }, action: "submission.open", targetType: "submission_request", targetId: full.req.id, departmentId: full.dept.id, ip: meta.ip, details: { code: full.req.code } });
  redirect(`/s/${full.req.code}`);
}

/** "Not you?" Forget the USN on this browser. */
export async function changeUsnAction(code: string): Promise<void> {
  const c = String(code).toUpperCase();
  if (/^[A-Z0-9]{6,12}$/.test(c)) await clearStudentSession(c);
  redirect(`/s/${c}`);
}
