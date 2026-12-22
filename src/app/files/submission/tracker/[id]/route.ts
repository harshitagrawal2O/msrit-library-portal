import { authorizeRequestView } from "@/lib/classroom/access";
import { trackerCsv, trackerCsvName } from "@/lib/classroom/export";

export const dynamic = "force-dynamic";

/** Tracker as CSV (CLS-8). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await authorizeRequestView((await ctx.params).id);
  if (a instanceof Response) return a;
  return new Response(await trackerCsv(a.full), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${trackerCsvName(a.full)}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
