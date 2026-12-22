"use server";

import { and, eq, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { ensure, requireActor } from "@/lib/auth/guards";
import { sendMail } from "@/lib/mailer";
import { can } from "@/lib/permissions";
import { clientKey, take } from "@/lib/rate-limit";
import { metaFrom, requestMeta } from "@/lib/request-meta";
import { getSetting } from "@/lib/settings";
import { questionSchema, type AskState } from "./ask-librarian";

const HOUR = 60 * 60 * 1000;

/**
 * Public "Ask a librarian" form. Order of defences: honeypot (a filled hidden field gets a fake success so bots learn nothing),
 * per-client and per-address throttle, strict validation, then store, then email. The question is stored first, so it is never
 * lost when mail delivery fails (the librarian still sees it in the dashboard).
 */
export async function askLibrarianAction(_prev: AskState, form: FormData): Promise<AskState> {
  const raw = {
    name: String(form.get("name") ?? ""),
    email: String(form.get("email") ?? ""),
    category: String(form.get("category") ?? ""),
    question: String(form.get("question") ?? ""),
  };
  if (String(form.get("website") ?? "") !== "") return { status: "ok", message: "Thank you. Your question has been sent to the library." };

  const h = await headers();
  const gate = take(`ask:${clientKey(h)}`, 5, HOUR);
  if (!gate.ok) return { status: "error", message: `You have sent several questions already. Please try again in ${Math.ceil(gate.retryAfter / 60)} minutes.`, values: raw };

  const p = questionSchema.safeParse(raw);
  if (!p.success) {
    const fieldErrors: NonNullable<AskState["fieldErrors"]> = {};
    for (const i of p.error.issues) {
      const k = i.path[0] as keyof typeof raw;
      if (!fieldErrors[k]) fieldErrors[k] = i.message;
    }
    return { status: "error", message: "Please check the highlighted fields.", fieldErrors, values: raw };
  }
  const q = p.data;
  const perEmail = take(`ask-email:${q.email.toLowerCase()}`, 3, HOUR);
  if (!perEmail.ok) return { status: "error", message: "This email address has sent several questions already. Please wait a while before sending another.", values: raw };

  const db = await getDb();
  const [row] = await db
    .insert(schema.askQuestions)
    .values({ name: q.name, email: q.email, category: q.category, question: q.question, ip: metaFrom(h).ip })
    .returning();

  const contact = await getSetting("site.contact");
  const site = await getSetting("site.name");
  let notified = false;
  try {
    if (contact.email) {
      const d = await sendMail({
        to: contact.email,
        replyTo: q.email,
        subject: `[Ask a librarian] ${q.category}`,
        text: `A reader sent a question through the website.\n\nName: ${q.name}\nEmail: ${q.email}\nAbout: ${q.category}\n\n${q.question}\n\nReply to this email to answer, then mark the question answered in the dashboard (Reader questions).`,
      });
      notified = d.ok;
    }
    await sendMail({
      to: q.email,
      subject: `We received your question - ${site}`,
      text: `Hello ${q.name},\n\nThank you for writing to the ${site}. A librarian will reply to this address.\n\nYour question (${q.category}):\n\n${q.question}\n\nThis is an automatic message; please do not reply to it.`,
    });
  } catch (e) {
    console.error("ask-a-librarian: email failed", e instanceof Error ? e.message : e);
  }
  if (notified) await db.update(schema.askQuestions).set({ notified: true }).where(eq(schema.askQuestions.id, row.id));
  revalidatePath("/dashboard/librarian/questions");
  return { status: "ok", message: "Thank you. Your question has been sent to the library. A confirmation is on its way to your email." };
}

const idSchema = z.guid();

/** Librarian (or super admin): mark a question answered, or reopen it. */
export async function setQuestionStatusAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  ensure(can.editSite(actor));
  const id = idSchema.safeParse(form.get("id"));
  const answered = form.get("to") === "answered";
  if (!id.success) return;
  const db = await getDb();
  const [row] = await db
    .update(schema.askQuestions)
    .set({ status: answered ? "answered" : "new", answeredAt: answered ? new Date() : null, answeredBy: answered ? actor.id : null })
    .where(and(eq(schema.askQuestions.id, id.data), isNull(schema.askQuestions.deletedAt)))
    .returning();
  if (!row) return;
  await audit({ actor, action: answered ? "question.answer" : "question.reopen", targetType: "ask_question", targetId: row.id, details: { category: row.category }, ip: (await requestMeta()).ip });
  revalidatePath("/dashboard/librarian/questions");
}
