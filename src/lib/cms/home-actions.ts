"use server";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { ensure, requireActor } from "@/lib/auth/guards";
import { can } from "@/lib/permissions";
import { requestMeta } from "@/lib/request-meta";
import { getSetting, setSetting } from "@/lib/settings";
import { DEFAULT_HOME, homeSchema, normalizeSections, resolveHome } from "./home-config";

export type HomeSaveResult = { ok: true } | { ok: false; error: string };

const MEDIA_URL = /^\/files\/site\/([0-9a-f-]{36})$/i;

/**
 * Librarian only. Re-checks the actor, validates every field with the shared schema, checks that every picture taken from the
 * media library exists, stores `site.home`, writes an audit entry and refreshes the home page. `null` restores the standard page.
 */
export async function saveHomeAction(input: unknown): Promise<HomeSaveResult> {
  const actor = await requireActor();
  ensure(can.editSite(actor));
  let value;
  if (input === null) value = DEFAULT_HOME();
  else {
    const p = homeSchema.safeParse(input);
    if (!p.success) {
      const i = p.error.issues[0];
      const where = i.path.filter((x) => typeof x === "string").join(" > ");
      return { ok: false, error: `${i.message}${where ? ` (${where})` : ""}` };
    }
    value = { ...p.data, sections: normalizeSections(p.data.sections) };
  }
  const ids = new Set<string>();
  for (const u of [value.hero.imageUrl, ...value.resources.map((r) => r.image)]) {
    const m = MEDIA_URL.exec(u);
    if (m) ids.add(m[1]);
  }
  if (ids.size) {
    const db = await getDb();
    const rows = await db
      .select({ id: schema.mediaFiles.id, mime: schema.mediaFiles.mimeType })
      .from(schema.mediaFiles)
      .where(and(inArray(schema.mediaFiles.id, [...ids]), eq(schema.mediaFiles.kind, "site"), isNull(schema.mediaFiles.deletedAt)));
    const ok = new Set(rows.filter((r) => r.mime.startsWith("image/")).map((r) => r.id));
    if ([...ids].some((id) => !ok.has(id))) return { ok: false, error: "A chosen picture is missing from the media library. Choose it again." };
  }
  const before = resolveHome(await getSetting("site.home"));
  const changed = (Object.keys(value) as (keyof typeof value)[]).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(value[k]));
  await setSetting("site.home", value, actor.id);
  await audit({ actor, action: input === null ? "home.reset" : "home.update", targetType: "settings", targetId: "site.home", details: { parts: changed }, ip: (await requestMeta()).ip });
  revalidatePath("/");
  revalidatePath("/", "layout");
  revalidatePath("/dashboard/site/home");
  return { ok: true };
}
