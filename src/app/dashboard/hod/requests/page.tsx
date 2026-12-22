import { Alert, PageHeading } from "@/components/ui";
import { RequestList } from "@/components/classroom/request-list";
import { requireRole } from "@/lib/auth/guards";
import { listRequestsFor } from "@/lib/classroom/queries";

export const metadata = { title: "Submission requests" };
export const dynamic = "force-dynamic";

export default async function HodRequestsPage() {
  const actor = await requireRole(["hod"]);
  const items = await listRequestsFor(actor);
  return (
    <>
      <PageHeading title="Submission requests" lead="Every request your staff have created in your department. You can view the tracker and download files; only the staff member can change a request." />
      <Alert tone="info" className="mb-6">
        This view is read-only.
      </Alert>
      <RequestList items={items} base="/dashboard/hod/requests" showStaff />
    </>
  );
}
