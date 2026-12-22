/**
 * What the librarian can change on the home page (setting `site.home`). Pure module: the admin form (client) and the
 * server share this schema. Every default equals the fixed content in `content/home-data.ts`, so the page looks the same
 * until the librarian saves a change. The opening hours, catalogue and remote-access addresses, news and the site name
 * stay in their own settings; the six libraries, the people and the reader quote stay in `home-data.ts`.
 */
import { z } from "zod";
import { external, highlights, photos, resources, sathneAsks, services, stats, type IconName } from "@/content/home-data";
import { isSafeHref, LINK_PROBLEM } from "./links";

export const ICON_NAMES: IconName[] = [
  "book", "globe", "file", "message", "newspaper", "layers", "sparkles", "cpu", "list", "database",
  "code", "briefcase", "target", "video", "lightbulb", "landmark", "graduation",
];

export const HOME_SECTION_IDS = ["quick", "hours", "news", "libraries", "stats", "services", "resources", "people", "testimonial", "sathne"] as const;
export type HomeSectionId = (typeof HOME_SECTION_IDS)[number];
export const HOME_SECTION_LABELS: Record<HomeSectionId, string> = {
  quick: "Quick actions",
  hours: "Opening hours",
  news: "News and events",
  libraries: "Our six libraries",
  stats: "The library in numbers",
  services: "Services and best practices",
  resources: "Resource highlights",
  people: "Library people",
  testimonial: "From a reader",
  sathne: "Ask Sathne",
};

const text = (n: number) => z.string().trim().max(n);
const req = (n: number, msg: string) => z.string().trim().min(1, msg).max(n);
const href = z.string().trim().max(2000).refine((v) => isSafeHref(v), { message: LINK_PROBLEM });
/** A picture on this site (the public folder or the media library) or an https address. */
const imageUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => (v.startsWith("/") ? /^\/(img|files\/site)\/[\w./-]+$/.test(v) && !v.includes("..") : /^https:\/\//i.test(v) && isSafeHref(v)), {
    message: "Choose a picture from the media library.",
  });
const icon = z.enum(ICON_NAMES as [IconName, ...IconName[]]);

export const homeSchema = z.object({
  hero: z.object({
    /** Empty means the site tagline. */
    heading: text(160),
    /** Empty means the standard sentence about the six libraries. */
    lead: text(400),
    imageUrl,
    imageAlt: req(200, "Describe the hero picture for people who cannot see it."),
    ctas: z.array(z.object({ label: req(60, "Every button needs a label."), href })).max(2),
  }),
  /** kind "opac" and "remote" take their address from the site settings and disappear when that setting is empty. */
  quickLinks: z
    .array(
      z
        .object({ kind: z.enum(["link", "opac", "remote"]), title: req(80, "Every quick link needs a title."), body: text(200), href: z.string().trim().max(2000), icon })
        .refine((q) => q.kind !== "link" || isSafeHref(q.href), { message: LINK_PROBLEM, path: ["href"] }),
    )
    .max(8),
  /** Announcement tiles in the orange bar. Shown only when the library has no current news items. */
  highlights: z.array(z.object({ title: req(80, "Every notice needs a title."), body: text(160), href })).max(8),
  stats: z.array(z.object({ value: req(24, "Every number needs a value."), label: req(120, "Every number needs a label.") })).max(8),
  services: z.array(z.object({ title: req(80, "Every service needs a title."), note: text(40), href, icon })).max(24),
  resources: z.array(z.object({ title: req(80, "Every resource needs a title."), href, image: imageUrl, body: text(240) })).max(12),
  sathne: z.object({
    heading: req(80, "The call-out needs a heading."),
    body: text(600),
    buttonLabel: req(40, "The button needs a label."),
    asks: z.array(req(120, "A suggested question cannot be empty.")).max(6),
  }),
  sections: z.array(z.object({ id: z.enum(HOME_SECTION_IDS), visible: z.boolean() })).max(HOME_SECTION_IDS.length),
});
export type HomeConfig = z.infer<typeof homeSchema>;

export const HERO_LEAD_AUTO = (institute: string, founded: number) =>
  `Books, journals, theses and e-resources across six libraries on the ${institute} campus, serving readers since ${founded}.`;

export const SATHNE_BODY_DEFAULT =
  "Sathne is the library\u2019s assistant. Ask it about opening hours, find books on a topic or track down previous question papers, in English or Kannada. Search the VTU e-resources from the chat after you sign in with your own VTU account.";

/** The home page exactly as it was before it became editable. */
export const DEFAULT_HOME = (): HomeConfig => ({
  hero: { heading: "", lead: "", imageUrl: photos.hero, imageAlt: "The MSRIT campus, home of the Library & Information Centre", ctas: [] },
  quickLinks: [
    { kind: "opac", title: "Search the catalogue", body: "Find books, journals and theses across all six libraries.", href: "", icon: "book" },
    { kind: "remote", title: "Remote access", body: "Use VTU Consortium e-journals and e-books from anywhere.", href: "", icon: "globe" },
    { kind: "link", title: "Previous question papers", body: "Past MSRIT semester exam papers, available 24x7.", href: external.questionPapers, icon: "file" },
    { kind: "link", title: "Ask a librarian", body: "Reference help, literature searches and research queries.", href: "/ask-a-librarian", icon: "message" },
  ],
  highlights: highlights.map((h) => ({ ...h })),
  stats: stats.map((s) => ({ ...s })),
  services: services.map((s) => ({ title: s.title, note: s.note ?? "", href: s.href, icon: s.icon })),
  resources: resources.map((r) => ({ ...r })),
  sathne: { heading: "Ask Sathne", body: SATHNE_BODY_DEFAULT, buttonLabel: "Ask Sathne", asks: [...sathneAsks] },
  sections: HOME_SECTION_IDS.map((id) => ({ id, visible: true })),
});

/** Every section exactly once, in the saved order; sections missing from a saved value are appended (visible). */
export function normalizeSections(list: { id: HomeSectionId; visible: boolean }[]) {
  const seen = new Set<HomeSectionId>();
  const out: { id: HomeSectionId; visible: boolean }[] = [];
  for (const s of list) if (!seen.has(s.id)) (seen.add(s.id), out.push({ id: s.id, visible: s.visible }));
  for (const id of HOME_SECTION_IDS) if (!seen.has(id)) out.push({ id, visible: true });
  return out;
}

/** A stored value (or nothing) to a valid config. Anything that does not validate falls back to the defaults, never to a broken page. */
export function resolveHome(raw: unknown): HomeConfig {
  const base = DEFAULT_HOME();
  if (!raw || typeof raw !== "object") return base;
  const p = homeSchema.safeParse({ ...base, ...(raw as object) });
  if (!p.success) return base;
  return { ...p.data, sections: normalizeSections(p.data.sections) };
}
