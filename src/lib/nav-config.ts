import type { Role } from "@/db/schema";

/**
 * Dashboard navigation per role, in groups. Every route here is owned by exactly one workstream (see docs/ARCHITECTURE.md).
 * `icon` is a key into ICONS in components/dash-nav.tsx (strings, so the config can be read by server code).
 */
export type NavItem = { label: string; href: string; icon: string; owner: "foundation" | "cms" | "accounts" | "material" | "classroom" | "archive" };
export type NavGroup = { title?: string; items: NavItem[] };

const librarianGroups = (home: boolean): NavGroup[] => [
  ...(home ? [{ items: [{ label: "Overview", href: "/dashboard/librarian", icon: "home", owner: "accounts" } as NavItem] }] : []),
  {
    title: "Website",
    items: [
      { label: "Website editor", href: "/dashboard/pages", icon: "pencil", owner: "cms" },
      { label: "Media library", href: "/dashboard/media", icon: "image", owner: "cms" },
      { label: "Home page", href: "/dashboard/site/home", icon: "pencil", owner: "cms" },
      { label: "Site settings", href: "/dashboard/site", icon: "settings", owner: "cms" },
      { label: "Reader questions", href: "/dashboard/librarian/questions", icon: "inbox", owner: "cms" },
    ],
  },
  {
    title: "Departments",
    items: [
      { label: "Departments", href: "/dashboard/librarian/departments", icon: "building", owner: "accounts" },
      { label: "HOD access", href: "/dashboard/librarian/hod-access", icon: "key", owner: "accounts" },
      { label: "HOD requests", href: "/dashboard/librarian/hod-requests", icon: "inbox", owner: "accounts" },
    ],
  },
  {
    title: "Material",
    items: [
      { label: "Course packs", href: "/dashboard/librarian/course-packs", icon: "book", owner: "material" },
      { label: "Submissions archive", href: "/dashboard/librarian/archive", icon: "archive", owner: "archive" },
      { label: "New academic year", href: "/dashboard/librarian/rollover", icon: "calendar", owner: "accounts" },
    ],
  },
  {
    title: "System",
    items: [
      { label: "Storage and backups", href: "/dashboard/librarian/storage", icon: "disk", owner: "accounts" },
      { label: "Sathne assistant key", href: "/dashboard/librarian/sathne", icon: "key", owner: "accounts" },
      { label: "Activity log", href: "/dashboard/activity", icon: "list", owner: "accounts" },
    ],
  },
];

export const DASHBOARD_NAV_GROUPS: Record<Role, NavGroup[]> = {
  super_admin: [
    { items: [{ label: "Overview", href: "/dashboard/admin", icon: "home", owner: "accounts" }] },
    {
      title: "Administration",
      items: [
        { label: "Librarian account", href: "/dashboard/admin/librarian", icon: "user", owner: "accounts" },
        { label: "System settings", href: "/dashboard/admin/settings", icon: "settings", owner: "accounts" },
      ],
    },
    ...librarianGroups(false).map((g) => (g.title === "System" ? { ...g, items: g.items } : g)),
  ],
  librarian: librarianGroups(true),
  hod: [
    { items: [{ label: "Overview", href: "/dashboard/hod", icon: "home", owner: "accounts" }] },
    {
      title: "My department",
      items: [
        { label: "Department pages", href: "/dashboard/pages", icon: "pencil", owner: "cms" },
        { label: "Syllabus and copies", href: "/dashboard/hod/resources", icon: "file", owner: "accounts" },
        { label: "Subjects", href: "/dashboard/hod/subjects", icon: "book", owner: "accounts" },
        { label: "Staff logins", href: "/dashboard/hod/staff", icon: "key", owner: "accounts" },
      ],
    },
    {
      title: "Work",
      items: [
        { label: "Course packs", href: "/dashboard/hod/course-packs", icon: "archive", owner: "material" },
        { label: "Submission requests", href: "/dashboard/hod/requests", icon: "inbox", owner: "classroom" },
        { label: "Requests to librarian", href: "/dashboard/hod/librarian-requests", icon: "send", owner: "accounts" },
        { label: "Activity log", href: "/dashboard/activity", icon: "list", owner: "accounts" },
      ],
    },
  ],
  staff: [
    { items: [{ label: "Overview", href: "/dashboard/staff", icon: "home", owner: "material" }] },
    {
      title: "My work",
      items: [
        { label: "Study material", href: "/dashboard/staff/material", icon: "book", owner: "material" },
        { label: "Submission requests", href: "/dashboard/staff/requests", icon: "inbox", owner: "classroom" },
        { label: "Activity log", href: "/dashboard/activity", icon: "list", owner: "accounts" },
      ],
    },
  ],
};

/** Flat list, kept for code that only needs the routes. */
export const DASHBOARD_NAV: Record<Role, NavItem[]> = Object.fromEntries(
  (Object.keys(DASHBOARD_NAV_GROUPS) as Role[]).map((r) => [r, DASHBOARD_NAV_GROUPS[r].flatMap((g) => g.items)]),
) as Record<Role, NavItem[]>;
