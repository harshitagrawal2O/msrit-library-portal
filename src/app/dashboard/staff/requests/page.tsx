import { PageHeading, LinkButton } from "@/components/ui";
import { RequestList } from "@/components/classroom/request-list";
import { requireRole } from "@/lib/auth/guards";
import { listRequestsFor } from "@/lib/classroom/queries";

export const metadata = { title: "Submission requests" };
export const dynamic = "force-dynamic";

export default async function StaffRequestsPage() {
  const actor = await requireRole(["staff"]);
  const items = await listRequestsFor(actor);
  return (
    <>
      <PageHeading title="Submission requests" lead="Collect student work with a link. Students need only their USN.">
        <LinkButton href="/dashboard/staff/requests/new">New request</LinkButton>
      </PageHeading>
      <RequestList items={items} base="/dashboard/staff/requests" emptyHint="Create a request, share its link or QR code, and student work arrives here, one version at a time." />
    </>
  );
}
