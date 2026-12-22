import { redirect } from "next/navigation";
import { requireActor } from "@/lib/auth/guards";
import { ROLE_HOME } from "@/lib/permissions";

export default async function DashboardIndex() {
  const actor = await requireActor();
  redirect(ROLE_HOME[actor.role]);
}
