import "server-only";
import { z } from "zod";
import { requireActor } from "@/lib/auth/guards";
import { requestMeta } from "@/lib/request-meta";
import type { ActionResult } from "./result";

/** Signed-in actor (redirects to login otherwise) and the request IP, for every server action. */
export async function actionContext() {
  const actor = await requireActor();
  const meta = await requestMeta();
  return { actor, ip: meta.ip };
}

/** Validate FormData with a zod schema; the first problem becomes a plain message. */
export function parseForm<T extends z.ZodType>(schema: T, fd: FormData): { ok: true; data: z.infer<T> } | { ok: false; error: string } {
  const raw: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) {
    if (typeof v === "string" && k in raw) {
      const prev = raw[k];
      raw[k] = Array.isArray(prev) ? [...prev, v] : [prev, v];
    } else if (typeof v === "string") raw[k] = v;
  }
  const r = schema.safeParse(raw);
  if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? "Please check the form." };
  return { ok: true, data: r.data };
}

export const fail = (error?: string): ActionResult => ({ error: error ?? "Something went wrong. Please try again." });

/** Email address as typed: trimmed, lower-cased, checked. */
export const emailField = z.string().trim().toLowerCase().max(200, "That email is too long.").pipe(z.email("Enter a valid email address."));
