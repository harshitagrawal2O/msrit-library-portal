/**
 * The twelve section types, each with a typed data shape (zod). The same schemas run when a draft is saved, when a
 * version is published and again when a public page is rendered, so bad data can never reach a visitor.
 * Pure module: imported by the editor (client) and by server code.
 */
import { z } from "zod";
import { isSafeHref, LINK_PROBLEM, youtubeId } from "./links";

export const SECTION_TYPES = ["text", "image", "banner", "video", "gallery", "cards", "links", "notices", "file", "button", "contact", "table"] as const;
export type SectionType = (typeof SECTION_TYPES)[number];

export const CARD_ICONS = [
  "book", "globe", "file", "message", "clock", "users", "library", "search", "newspaper", "graduation", "calendar", "map", "mail", "phone", "layers", "video", "database", "download",
] as const;
export type CardIcon = (typeof CARD_ICONS)[number];

const short = (max: number) => z.string().trim().max(max);

/** A safe element id for in-page links: lower-case letters, digits and single hyphens, at most 60 characters. */
export const toAnchor = (s: string) =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
/** Optional on every section: the id other links on the page can point to (`#name`). Always stored sanitised. */
const anchor = { anchorId: z.string().max(200).default("").transform(toAnchor) };
const href = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => v === "" || isSafeHref(v), { message: LINK_PROBLEM })
  .default("");
const mediaId = z.guid().nullable().default(null);
const rich = z.string().max(20000).default("");
const alt = short(300).default("");

const text = z.object({
  ...anchor,
  heading: short(160).default(""),
  body: rich,
  align: z.enum(["left", "center"]).default("left"),
  panel: z.boolean().default(false),
});

const image = z
  .object({
    ...anchor,
    mediaId,
    alt,
    decorative: z.boolean().default(false),
    caption: short(300).default(""),
    href,
    size: z.enum(["full", "wide", "half"]).default("wide"),
  })
  .refine((d) => !d.mediaId || d.decorative || d.alt.length > 0, { message: "Describe the picture in the alt text box, or tick the decorative box.", path: ["alt"] });

const banner = z.object({
  ...anchor,
  title: short(200).default(""),
  text: short(600).default(""),
  mediaId,
  alt,
  tone: z.enum(["indigo", "plum", "light"]).default("indigo"),
  search: z.boolean().default(false),
  searchLabel: short(80).default("Search the library catalogue"),
  buttonLabel: short(60).default(""),
  buttonHref: href,
});

const video = z
  .object({
    ...anchor,
    source: z.enum(["upload", "youtube"]).default("youtube"),
    mediaId,
    youtubeUrl: short(500).default(""),
    title: short(200).default(""),
    caption: short(300).default(""),
  })
  .refine((d) => d.source !== "youtube" || d.youtubeUrl === "" || youtubeId(d.youtubeUrl) !== null, {
    message: "This is not a YouTube link. Paste the address from the YouTube share button.",
    path: ["youtubeUrl"],
  });

const galleryImage = z.object({ mediaId: z.guid(), alt: short(300).default(""), caption: short(300).default("") });
const gallery = z.object({
  ...anchor,
  heading: short(160).default(""),
  columns: z.enum(["2", "3", "4"]).default("3"),
  /** "portrait" shows each picture 4:5 without cutting off heads (people photos); "landscape" is 4:3. */
  shape: z.enum(["landscape", "portrait"]).default("landscape"),
  images: z.array(galleryImage).max(24).default([]),
});

const card = z.object({
  title: short(160).default(""),
  text: short(600).default(""),
  href,
  icon: z.enum(CARD_ICONS).nullable().default(null),
  mediaId,
  alt,
});
const cards = z.object({
  ...anchor,
  heading: short(160).default(""),
  intro: short(600).default(""),
  columns: z.enum(["2", "3", "4"]).default("3"),
  cards: z.array(card).max(24).default([]),
});

const linkItem = z.object({ label: short(160).default(""), href, note: short(200).default("") });
const links = z.object({
  ...anchor,
  heading: short(160).default(""),
  columns: z.enum(["1", "2", "3"]).default("2"),
  links: z.array(linkItem).max(60).default([]),
});

const noticeItem = z.object({ title: short(200).default(""), date: short(40).default(""), href });
const notices = z.object({
  ...anchor,
  heading: short(160).default("News and events"),
  source: z.enum(["news", "manual"]).default("news"),
  limit: z.number().int().min(1).max(20).default(6),
  items: z.array(noticeItem).max(40).default([]),
});

const file = z.object({
  ...anchor,
  mediaId,
  title: short(200).default(""),
  description: short(500).default(""),
});

const button = z.object({
  ...anchor,
  label: short(80).default(""),
  href,
  variant: z.enum(["primary", "secondary"]).default("primary"),
  align: z.enum(["left", "center"]).default("left"),
  newTab: z.boolean().default(false),
});

const contact = z.object({
  ...anchor,
  heading: short(160).default("Contact us"),
  useSite: z.boolean().default(true),
  email: short(200).default(""),
  phone: short(60).default(""),
  address: z.array(short(200)).max(8).default([]),
  hours: z.array(z.object({ days: short(80).default(""), time: short(80).default("") })).max(10).default([]),
  mapUrl: href,
});


/**
 * A real data table: column headings, rows of text cells, optional caption. Cells take the same inline markup as rich text
 * (`**bold**`, `[label](https://link)`). Rows are padded or cut to the number of columns so the grid is always rectangular.
 */
const table = z
  .object({
    ...anchor,
    heading: short(160).default(""),
    caption: short(300).default(""),
    columns: z.array(short(160)).min(1).max(12),
    rows: z.array(z.array(short(1000)).max(12)).max(300).default([]),
    /** The first cell of every row is a row heading (th scope="row"). */
    rowHeaders: z.boolean().default(true),
  })
  .transform((d) => ({ ...d, rows: d.rows.map((r) => Array.from({ length: d.columns.length }, (_, i) => r[i] ?? "")) }));

export const sectionSchemas = { text, image, banner, video, gallery, cards, links, notices, file, button, contact, table } as const;
export type SectionData = {
  text: z.infer<typeof text>;
  image: z.infer<typeof image>;
  banner: z.infer<typeof banner>;
  video: z.infer<typeof video>;
  gallery: z.infer<typeof gallery>;
  cards: z.infer<typeof cards>;
  links: z.infer<typeof links>;
  notices: z.infer<typeof notices>;
  file: z.infer<typeof file>;
  button: z.infer<typeof button>;
  contact: z.infer<typeof contact>;
  table: z.infer<typeof table>;
};

/** A section as the editor and the published snapshot hold it. `data` is validated per type with `parseSection`. */
export type Section = { id: string; type: SectionType; hidden: boolean; data: unknown };
export type ParsedSection = { [T in SectionType]: { id: string; type: T; hidden: boolean; data: SectionData[T] } }[SectionType];

export const isSectionType = (t: unknown): t is SectionType => typeof t === "string" && (SECTION_TYPES as readonly string[]).includes(t);

export type ParseResult = { ok: true; section: ParsedSection } | { ok: false; error: string };

/** Validate one section. On success `data` has every default filled in. */
export function parseSection(s: { id: string; type: unknown; hidden?: boolean; data: unknown }): ParseResult {
  if (!isSectionType(s.type)) return { ok: false, error: "Unknown section type." };
  const r = sectionSchemas[s.type].safeParse(s.data ?? {});
  if (!r.success) {
    const issue = r.error.issues[0];
    const where = issue.path.length ? ` (${issue.path.join(" > ")})` : "";
    return { ok: false, error: `${issue.message}${where}` };
  }
  return { ok: true, section: { id: s.id, type: s.type, hidden: !!s.hidden, data: r.data } as ParsedSection };
}

export const SECTION_META: Record<SectionType, { label: string; hint: string }> = {
  text: { label: "Text", hint: "A heading and paragraphs, lists and links." },
  image: { label: "Image", hint: "One picture with a caption and an optional link." },
  banner: { label: "Banner", hint: "A large title over a picture, with an optional catalogue search box." },
  video: { label: "Video", hint: "A YouTube video or an uploaded video file." },
  gallery: { label: "Gallery", hint: "A grid of pictures." },
  cards: { label: "Cards and icon links", hint: "Boxes with an icon or picture, a title and a link." },
  links: { label: "Link list", hint: "A list of links, one per line." },
  notices: { label: "Notice list", hint: "News and events from the news manager, or notices you type in." },
  file: { label: "PDF or file", hint: "A file people can open or download." },
  button: { label: "Button", hint: "One button that links to a page or file." },
  contact: { label: "Contact block", hint: "Email, address, phone and opening hours." },
  table: { label: "Table", hint: "Rows and columns of facts: fees, timings, lists with several details." },
};

/** What a new section of each type starts with. Every default passes its own schema. */
export function defaultData(type: SectionType): unknown {
  switch (type) {
    case "text":
      return sectionSchemas.text.parse({ heading: "New section", body: "Write your text here." });
    case "cards":
      return sectionSchemas.cards.parse({ heading: "", cards: [{ title: "First card", text: "A short description.", icon: "book" }] });
    case "links":
      return sectionSchemas.links.parse({ heading: "Useful links", links: [{ label: "Link name", href: "https://example.org" }] });
    case "button":
      return sectionSchemas.button.parse({ label: "Button text", href: "/" });
    case "table":
      return sectionSchemas.table.parse({ heading: "New table", columns: ["Column 1", "Column 2"], rows: [["", ""]] });
    default:
      return sectionSchemas[type].parse({});
  }
}

export const newSectionId = () => globalThis.crypto.randomUUID();

/** Media ids a section points at (for the media-in-use check and for loading image details when rendering). */
export function mediaIdsOf(type: SectionType | string, data: unknown): string[] {
  const d = (data ?? {}) as Record<string, unknown>;
  const ids: unknown[] = [];
  switch (type) {
    case "image":
    case "banner":
    case "video":
    case "file":
      ids.push(d.mediaId);
      break;
    case "gallery":
      for (const i of (d.images as { mediaId?: unknown }[]) ?? []) ids.push(i?.mediaId);
      break;
    case "cards":
      for (const c of (d.cards as { mediaId?: unknown }[]) ?? []) ids.push(c?.mediaId);
      break;
  }
  return ids.filter((x): x is string => typeof x === "string");
}

export const snapshotSchema = z.object({
  title: z.string().max(200),
  sections: z.array(z.object({ id: z.string(), type: z.string(), hidden: z.boolean().default(false), data: z.unknown() })).max(80),
});
export type Snapshot = z.infer<typeof snapshotSchema>;

/** Slugs that belong to the application and can never be used by a site page. */
export const RESERVED_SLUGS = [
  "login", "dashboard", "files", "s", "account", "setup", "api", "departments", "course-packs", "coursepack", "preview", "forbidden", "icon", "img", "robots.txt", "sitemap.xml", "_next",
];

export const slugify = (s: string) =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
