import Link from "next/link";
import clsx from "clsx";
import { Building2, CalendarDays, Image as ImageIcon, Inbox, LayoutTemplate, Pencil } from "lucide-react";
import { Card, PageHeading } from "@/components/ui";
import { LibrarianCards } from "@/components/accounts/home-cards";
import { NeedsAttention } from "@/components/accounts/attention";
import { KeyRotationBanner } from "@/components/accounts/key-banner";
import { librarianSummary } from "@/lib/accounts/summary";
import { requireRole } from "@/lib/auth/guards";

export const metadata = { title: "Librarian home" };

const SHORTCUTS = [
  { href: "/dashboard/pages", label: "Edit the website", text: "Click on any page and change its text and pictures directly.", icon: Pencil, primary: true },
  { href: "/dashboard/site", label: "Header and footer", text: "Name, logo, phone, email and opening hours.", icon: LayoutTemplate },
  { href: "/dashboard/librarian/departments", label: "Add a department", text: "Creates its page and the HOD login in one step.", icon: Building2 },
  { href: "/dashboard/librarian/hod-requests", label: "Answer HOD requests", text: "Read, reply and set the status.", icon: Inbox },
  { href: "/dashboard/media", label: "Pictures and files", text: "Upload once, use anywhere on the website.", icon: ImageIcon },
  { href: "/dashboard/librarian/rollover", label: "New academic year", text: "Archive last year's course packs.", icon: CalendarDays },
];

export default async function LibrarianHome() {
  const actor = await requireRole(["librarian", "super_admin"]);
  const summary = await librarianSummary();
  return (
    <>
      <PageHeading title="Librarian home" lead={`Welcome, ${actor.name}.`} />
      <KeyRotationBanner />
      <NeedsAttention s={summary} />
      <h2 className="font-display mb-3 text-xl font-bold text-ink">Library at a glance</h2>
      <LibrarianCards s={summary} />
      <h2 className="font-display mb-3 mt-10 text-xl font-bold text-ink">What do you want to do?</h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {SHORTCUTS.map((s) => (
          <Link key={s.href} href={s.href} className="block">
            <Card className={clsx("flex h-full items-start gap-4 hover:bg-paper-2", s.primary && "border-rose")}>
              <span className={clsx("flex size-11 shrink-0 items-center justify-center rounded-[6px]", s.primary ? "bg-rose text-on-rose" : "bg-rose-soft text-rose")}>
                <s.icon aria-hidden className="size-5" />
              </span>
              <span>
                <span className="font-ui block font-semibold text-ink">{s.label}</span>
                <span className="mt-1 block text-sm text-muted">{s.text}</span>
              </span>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
