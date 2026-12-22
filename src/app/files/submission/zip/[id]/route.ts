import { authorizeRequestView } from "@/lib/classroom/access";
import { submissionZipResponse } from "@/lib/classroom/export";

export const dynamic = "force-dynamic";

/** Whole request as a ZIP. ?mode=latest keeps only each USN's newest version; default is every version. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await authorizeRequestView((await ctx.params).id);
  if (a instanceof Response) return a;
  const latestOnly = new URL(req.url).searchParams.get("mode") === "latest";
  return submissionZipResponse(a.full, { latestOnly });
}
