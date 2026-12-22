import { notFound } from "next/navigation";
import { RequestDetail } from "@/components/classroom/request-detail";
import { ensure, requireRole } from "@/lib/auth/guards";
import { getRequestById } from "@/lib/classroom/queries";
import { can } from "@/lib/permissions";

export const metadata = { title: "Submission request" };
export const dynamic = "force-dynamic";

export default async function HodRequestPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ q?: string; filter?: string }> }) {
  const actor = await requireRole(["hod"]);
  const { id } = await params;
  const sp = await searchParams;
  const full = await getRequestById(id);
  if (!full) notFound();
  ensure(can.viewRequest(actor, { staffId: full.req.staffId, status: full.req.status }, full.dept.id));
  const filter = ["pending", "submitted", "late"].includes(sp.filter ?? "") ? sp.filter! : "all";
  return <RequestDetail full={full} base="/dashboard/hod/requests" readOnly q={sp.q ?? ""} filter={filter} />;
}
