"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import {
  Archive, BookOpen, Building2, CalendarDays, FileText, HardDrive, Home, Image as ImageIcon, Inbox, KeyRound, ListChecks, Menu,
  Pencil, Send, Settings, UserCog,
} from "lucide-react";
import type { NavGroup } from "@/lib/nav-config";

const ICONS: Record<string, typeof Home> = {
  home: Home, pencil: Pencil, image: ImageIcon, settings: Settings, building: Building2, key: KeyRound, inbox: Inbox, book: BookOpen,
  archive: Archive, calendar: CalendarDays, disk: HardDrive, list: ListChecks, user: UserCog, file: FileText, send: Send,
};

/** Overview pages are exact matches; every other link is active for its own page and anything below it. */
function isActive(href: string, path: string, all: string[]) {
  if (path === href) return true;
  if (!path.startsWith(href + "/")) return false;
  // do not light up a parent when a longer sibling link matches better (e.g. /dashboard/librarian vs /dashboard/librarian/archive)
  return !all.some((h) => h !== href && h.length > href.length && (path === h || path.startsWith(h + "/")));
}

function Links({ groups, path }: { groups: NavGroup[]; path: string }) {
  const all = groups.flatMap((g) => g.items.map((i) => i.href));
  return (
    <div className="space-y-4">
      {groups.map((g, gi) => (
        <div key={gi}>
          {g.title && <p className="font-ui px-3 pb-1 text-xs font-semibold text-muted">{g.title}</p>}
          <ul className="space-y-0.5">
            {g.items.map((i) => {
              const Icon = ICONS[i.icon] ?? Home;
              const active = isActive(i.href, path, all);
              return (
                <li key={i.href}>
                  <Link
                    href={i.href}
                    aria-current={active ? "page" : undefined}
                    className={clsx(
                      "font-ui flex min-h-10 items-center gap-3 rounded-[4px] border-l-[3px] px-3 py-2 text-sm font-semibold",
                      active ? "border-rose bg-rose-soft text-ink" : "border-transparent text-ink hover:bg-paper-2",
                    )}
                  >
                    <Icon aria-hidden className={clsx("size-4 shrink-0", active ? "text-rose" : "text-muted")} />
                    {i.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function DashNav({ groups }: { groups: NavGroup[] }) {
  const path = usePathname();
  const all = groups.flatMap((g) => g.items);
  const current = all.find((i) => isActive(i.href, path, all.map((x) => x.href)))?.label;
  const mobile = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (mobile.current) mobile.current.open = false; // close the phone menu after choosing a page
  }, [path]);
  return (
    <nav aria-label="Dashboard" className="lg:w-64 lg:shrink-0">
      <details ref={mobile} className="rounded-[6px] border border-line bg-surface lg:hidden">
        <summary className="font-ui flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 text-sm font-semibold text-ink">
          <Menu aria-hidden className="size-4" />
          {current ? <><span className="text-muted">Menu:</span> {current}</> : "Menu"}
        </summary>
        <div className="border-t border-line p-2">
          <Links groups={groups} path={path} />
        </div>
      </details>
      <div className="sticky top-4 hidden max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[6px] border border-line bg-surface p-2 lg:block">
        <Links groups={groups} path={path} />
      </div>
    </nav>
  );
}
