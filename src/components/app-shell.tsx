import Image from "next/image";
import Link from "next/link";
import { logoutAction } from "@/lib/auth/actions";
import { DashNav } from "@/components/dash-nav";
import { DASHBOARD_NAV_GROUPS } from "@/lib/nav-config";
import { ROLE_LABEL } from "@/lib/permissions";
import type { Role } from "@/db/schema";

/** Frame for every dashboard page: indigo brand band, role navigation, signed-in user. */
export function AppShell({ user, children }: { user: { name: string; email: string; role: Role }; children: React.ReactNode }) {
  const groups = DASHBOARD_NAV_GROUPS[user.role];
  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <a href="#main" className="font-ui sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-[4px] focus:bg-surface focus:px-3 focus:py-2 focus:text-ink">Skip to content</a>
      <header className="band">
        <div className="container-x flex flex-wrap items-center justify-between gap-3 py-3">
          <Link href="/" className="flex items-center gap-3">
            <Image src="/img/logo.webp" alt="" width={40} height={39} priority />
            <span className="font-display leading-tight">
              <span className="block text-lg font-bold">MSRIT Library</span>
              <span className="font-ui block text-xs text-[var(--band-muted)]">Ramaiah Institute of Technology</span>
            </span>
          </Link>
          <div className="flex items-center gap-4">
            <Link href="/" target="_blank" className="font-ui hidden text-sm font-semibold text-white underline-offset-4 hover:underline sm:inline">View public site</Link>
            <div className="font-ui text-right text-xs leading-tight">
              <p className="text-sm font-semibold">{user.name}</p>
              <p className="text-[var(--band-muted)]">{ROLE_LABEL[user.role]}</p>
            </div>
            <form action={logoutAction}>
              <button className="font-ui min-h-10 rounded-[4px] border border-white/40 px-3 text-sm font-semibold text-white hover:bg-white/10" type="submit">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <div className="container-x flex flex-1 flex-col gap-6 py-6 lg:flex-row">
        <DashNav groups={groups} />
        <main id="main" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
    </div>
  );
}
