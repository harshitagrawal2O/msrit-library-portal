"use server";

import { z } from "zod";
import { audit } from "@/lib/audit";
import { actionContext, fail, parseForm } from "@/lib/accounts/action-utils";
import { refresh } from "@/lib/accounts/refresh";
import type { ActionResult } from "@/lib/accounts/result";
import { ensure } from "@/lib/auth/guards";
import { isLibrarian } from "@/lib/permissions";
import { take } from "@/lib/rate-limit";
import { testGroqKey } from "./agent";
import { getGroqKey, looksLikeGroqKey, saveGroqKey } from "./key";

/**
 * Chief librarian (and super admin) only. The key arrives in the form body, is checked, tested against Groq and stored
 * encrypted. It is never returned, logged, written to the audit log or rendered back.
 */
const keySchema = z.object({ key: z.string().trim().min(1, "Paste the new Groq key.").max(300, "That is too long to be a Groq key.") });

export async function replaceGroqKeyAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const { actor, ip } = await actionContext();
  ensure(isLibrarian(actor));
  if (!take(`groq-key:${actor.id}`, 10, 10 * 60_000).ok) return fail("Too many attempts. Wait a few minutes.");
  const p = parseForm(keySchema, fd);
  if (!p.ok) return fail(p.error);
  const key = p.data.key;
  if (!looksLikeGroqKey(key)) return fail("That does not look like a Groq key. It starts with gsk_ and has no spaces.");
  const test = await testGroqKey(key);
  if (!test.ok) return fail(`The key was not saved. ${test.message}`);
  await saveGroqKey(key);
  await audit({ actor, action: "sathne.groq_key.replace", targetType: "setting", targetId: "sathne.groq_key_enc", details: { last4: key.slice(-4) }, ip });
  refresh();
  return { ok: "The new key is saved and tested. Sathne uses it from now on." };
}

export async function testGroqKeyAction(_prev: ActionResult, _fd: FormData): Promise<ActionResult> {
  void _fd;
  const { actor, ip } = await actionContext();
  ensure(isLibrarian(actor));
  if (!take(`groq-test:${actor.id}`, 10, 10 * 60_000).ok) return fail("Too many tests. Wait a few minutes.");
  const key = await getGroqKey();
  if (!key) return fail("No Groq key is set yet. Paste one below.");
  const r = await testGroqKey(key);
  await audit({ actor, action: "sathne.groq_key.test", targetType: "setting", targetId: "sathne.groq_key_enc", details: { result: r.ok ? "pass" : "fail" }, ip });
  return r.ok ? { ok: `Pass. ${r.message}` } : fail(`Fail. ${r.message}`);
}
