"use server";

import { z } from "zod";
import { audit } from "@/lib/audit";
import { ensure } from "@/lib/auth/guards";
import { can } from "@/lib/permissions";
import { getSetting, setSetting, type SettingsShape } from "@/lib/settings";
import { EXT_MIME } from "@/lib/storage";
import { actionContext, emailField, fail, parseForm } from "../action-utils";
import { parseCidr } from "../network";
import { refresh } from "../refresh";
import type { ActionResult } from "../result";
import { createInvitedUser, disableUser, emailInUseMessage, enableUser, findUserByEmail, forceReset, loadUser, resendInvite } from "../users";

const personSchema = z.object({
  name: z.string().trim().min(2, "Enter the librarian's name.").max(120, "That name is too long."),
  email: emailField,
});

export async function createLibrarianAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const { actor, ip } = await actionContext();
  ensure(can.manageUsers(actor));
  const p = parseForm(personSchema, fd);
  if (!p.ok) return fail(p.error);
  const existing = await findUserByEmail(p.data.email);
  if (existing) return fail(emailInUseMessage(existing));
  const { result } = await createInvitedUser({ actor, ip, ...p.data, role: "librarian", prefix: "librarian" });
  refresh();
  return result;
}

const idSchema = z.object({ id: z.uuid({ error: "Unknown account." }) });

async function librarianTarget(fd: FormData) {
  const { actor, ip } = await actionContext();
  ensure(can.manageUsers(actor));
  const p = parseForm(idSchema, fd);
  if (!p.ok) return { error: p.error } as const;
  const user = await loadUser(p.data.id, "librarian"); // only librarian accounts: this page cannot touch any other role
  if (!user) return { error: "That librarian account was not found." } as const;
  return { actor, ip, user } as const;
}

export async function disableLibrarianAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const t = await librarianTarget(fd);
  if ("error" in t) return fail(t.error);
  await disableUser({ ...t, prefix: "librarian" });
  refresh();
  return { ok: `${t.user.name} can no longer sign in.` };
}

export async function enableLibrarianAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const t = await librarianTarget(fd);
  if ("error" in t) return fail(t.error);
  await enableUser({ ...t, prefix: "librarian" });
  refresh();
  return { ok: `${t.user.name} can sign in again.` };
}

export async function resetLibrarianAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const t = await librarianTarget(fd);
  if ("error" in t) return fail(t.error);
  const r = await forceReset({ ...t, prefix: "librarian" });
  refresh();
  return r;
}

export async function resendLibrarianInviteAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const t = await librarianTarget(fd);
  if ("error" in t) return fail(t.error);
  const r = await resendInvite({ ...t, prefix: "librarian" });
  refresh();
  return r;
}

// ── system settings ─────────────────────────────────────────────

const ACADEMIC_YEAR = /^(\d{4})-(\d{2})$/;
const settingsSchema = z.object({
  usnPattern: z.string().trim().min(3, "Enter the USN pattern.").max(200, "The USN pattern is too long."),
  campusCidrs: z.string().max(4000, "The campus network list is too long."),
  retentionYears: z.coerce.number({ error: "Enter the retention in whole years." }).int("Enter the retention in whole years.").min(1, "Keep submissions for at least 1 year.").max(10, "Retention cannot be more than 10 years."),
  maxMb: z.coerce.number({ error: "Enter the upload size limit in MB." }).int("Enter the upload size limit in whole MB.").min(1, "The upload size limit must be at least 1 MB.").max(500, "The upload size limit cannot be more than 500 MB."),
  maxFiles: z.coerce.number({ error: "Enter the number of files." }).int("Enter the number of files as a whole number.").min(1, "Allow at least 1 file.").max(20, "Allow at most 20 files."),
  allowedTypes: z.union([z.string(), z.array(z.string())]).transform((v) => (Array.isArray(v) ? v : [v])),
  hodApproval: z.string().optional(),
  academicYear: z.string().trim().regex(ACADEMIC_YEAR, "Write the academic year like 2026-27."),
});

export async function saveSettingsAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const { actor, ip } = await actionContext();
  ensure(can.manageUsers(actor)); // system settings are for the super admin
  const p = parseForm(settingsSchema, fd);
  if (!p.ok) return fail(p.error);
  const d = p.data;

  try {
    new RegExp(d.usnPattern);
  } catch {
    return fail("The USN pattern is not a valid pattern. Check the brackets and slashes, or put it back to the default.");
  }
  if (/\([^)]*[+*][^)]*\)[+*]/.test(d.usnPattern)) return fail("That USN pattern could make the server slow. Use a simpler pattern.");

  const cidrs = d.campusCidrs
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const badCidr = cidrs.find((c) => !parseCidr(c));
  if (badCidr) return fail(`"${badCidr}" is not a valid network range. Write it like 10.20.0.0/16, one per line.`);

  const types = [...new Set(d.allowedTypes.map((t) => t.trim().toLowerCase()).filter(Boolean))];
  if (!types.length) return fail("Allow at least one file type.");
  const unknown = types.find((t) => !(t in EXT_MIME));
  if (unknown) return fail(`The file type "${unknown}" is not supported.`);

  const m = ACADEMIC_YEAR.exec(d.academicYear)!;
  if ((Number(m[1]) + 1) % 100 !== Number(m[2])) return fail("The academic year must run over two consecutive years, for example 2026-27.");

  const next: Partial<SettingsShape> = {
    "usn.pattern": d.usnPattern,
    "campus.cidrs": cidrs,
    "retention.submissionYears": d.retentionYears,
    "upload.maxMb": d.maxMb,
    "upload.maxFiles": d.maxFiles,
    "upload.allowedTypes": types,
    "approval.hodPages": d.hodApproval === "on",
    "academic.currentYear": d.academicYear,
  };
  const changed: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of Object.keys(next) as (keyof SettingsShape)[]) {
    const before = await getSetting(key);
    if (JSON.stringify(before) !== JSON.stringify(next[key])) {
      changed[key] = { from: before, to: next[key] };
      await setSetting(key, next[key] as never, actor.id);
    }
  }
  if (Object.keys(changed).length) await audit({ actor, action: "settings.update", targetType: "settings", details: { changed }, ip });
  refresh();
  return { ok: Object.keys(changed).length ? "Settings saved." : "Nothing was changed." };
}
