import { AppShell } from "@/components/app-shell";
import { requireActor } from "@/lib/auth/guards";

export const metadata = { robots: { index: false, follow: false } };

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor({ next: "/dashboard" });
  return (
    <AppShell user={{ name: actor.user.name, email: actor.user.email, role: actor.role }}>
      {children}
    </AppShell>
  );
}
