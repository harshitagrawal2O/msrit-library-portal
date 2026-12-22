import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { getActor } from "@/lib/auth/guards";
import { can } from "@/lib/permissions";
import { metaFrom } from "@/lib/request-meta";
import { activityWhere, actionLabel, csvCell, type ActivityFilters } from "@/lib/accounts/activity";

const MAX_ROWS = 20000;

/** CSV of the activity the signed-in person may see, narrowed by the same filters as the page. Scope is applied on the server. */
export async function GET(req: Request) {
  const actor = await getActor();
  if (!actor || actor.user.mustChangePassword) return new Response("Please sign in.", { status: 401 });
  if (!can.viewAudit(actor)) return new Response("Forbidden", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const filters: ActivityFilters = {
    from: sp.get("from") || undefined,
    to: sp.get("to") || undefined,
    action: sp.get("action") || undefined,
    actor: sp.get("actor") || undefined,
    departmentId: sp.get("dept") || undefined,
  };
  const db = await getDb();
  const rows = await db
    .select({ r: schema.auditLog, dept: schema.departments.code })
    .from(schema.auditLog)
    .leftJoin(schema.departments, eq(schema.departments.id, schema.auditLog.departmentId))
    .where(activityWhere(actor, filters))
    .orderBy(desc(schema.auditLog.at))
    .limit(MAX_ROWS);
  const header = ["When (IST)", "Who", "What", "Action code", "Department", "Target type", "Target id", "IP", "Details"];
  const lines = [header.map(csvCell).join(",")];
  for (const { r, dept } of rows) {
    lines.push(
      [
        new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "medium", hour12: false }).format(r.at),
        r.actorLabel,
        actionLabel(r.action),
        r.action,
        dept ?? "",
        r.targetType ?? "",
        r.targetId ?? "",
        r.ip ?? "",
        JSON.stringify(r.details ?? {}),
      ]
        .map(csvCell)
        .join(","),
    );
  }
  await audit({ actor, action: "audit.export", targetType: "audit_log", details: { rows: rows.length, filters }, ip: metaFrom(req.headers).ip });
  return new Response("\uFEFF" + lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="activity-log-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
