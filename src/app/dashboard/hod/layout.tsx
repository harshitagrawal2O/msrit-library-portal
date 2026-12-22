import { requireRole } from "@/lib/auth/guards";

export default async function HodLayout({ children }: { children: React.ReactNode }) {
  await requireRole(["hod"]);
  return children;
}
