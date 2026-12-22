import { isExternalHref, safeHref } from "@/lib/cms/links";
import type { NavItem } from "@/lib/settings";
import type { MenuItem, NavEntry } from "./nav-menus";

type Input = {
  /** The `site.nav` setting. Empty means: use the page menu and the extra links instead. */
  nav: NavItem[];
  pages: { title: string; href: string }[];
  menuLinks: { label: string; href: string }[];
  departments: { name: string; href: string }[];
  /** The `site.topLinks` setting: shown as a last "Quick links" menu. */
  quickLinks: { label: string; href: string }[];
};

const toLink = (l: { label: string; href: string; note?: string }): MenuItem | null => {
  const href = safeHref(l.href);
  return href && l.label.trim() ? { label: l.label.trim(), href, note: l.note?.trim() || undefined, external: isExternalHref(href) } : null;
};

/** One list for the desktop menu bar and the phone menu, built from `site.nav` (or the page menu) plus the portal's own items. */
export function buildNavEntries({ nav, pages, menuLinks, departments, quickLinks }: Input): NavEntry[] {
  let entries: NavEntry[] = [];

  if (nav.length) {
    for (const item of nav) {
      const href = safeHref(item.href) ?? undefined;
      const groups = (item.groups ?? [])
        .map((g) => ({ heading: g.heading?.trim() || undefined, links: g.links.map(toLink).filter((x): x is MenuItem => !!x) }))
        .filter((g) => g.links.length > 0);
      if (!item.label.trim() || (!href && !groups.length)) continue;
      entries.push({ label: item.label.trim(), href, external: href ? isExternalHref(href) : undefined, groups: groups.length ? groups : undefined });
    }
    if (!entries.some((e) => e.href === "/")) entries.unshift({ label: "Home", href: "/" });
  } else {
    entries = [{ label: "Home", href: "/" }, ...pages.map((p) => ({ label: p.title, href: p.href }))];
  }

  // `site.nav` replaces the extra menu links; they only apply to the page menu.
  for (const l of nav.length ? [] : menuLinks) {
    const m = toLink(l);
    if (m && !entries.some((e) => e.href === m.href)) entries.push({ label: m.label, href: m.href, external: m.external });
  }
  if (!entries.some((e) => e.href === "/course-packs")) entries.push({ label: "Course packs", href: "/course-packs" });
  if (!entries.some((e) => e.href === "/remote-access")) entries.push({ label: "Remote access", href: "/remote-access" });
  if (departments.length) {
    entries.push({
      label: "Departments",
      groups: [{ links: [{ label: "All departments", href: "/departments", note: "Every department with a library page" }, ...departments.map((d) => ({ label: d.name, href: d.href }))] }],
    });
  }
  const quick = quickLinks.map(toLink).filter((x): x is MenuItem => !!x);
  if (quick.length) entries.push({ label: "Quick links", groups: [{ links: quick }] });
  return entries;
}
