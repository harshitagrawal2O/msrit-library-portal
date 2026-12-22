/** Data a section renderer needs besides its own fields. Plain JSON so the editor preview (client) can use it too. */
export type MediaInfo = { id: string; name: string; mime: string; width: number | null; height: number | null; alt: string; size: number };
export type NewsView = { id: string; title: string; body: string; href: string; eventDate: string };
export type SiteView = {
  email: string;
  phone: string;
  address: string[];
  hours: { days: string; time: string }[];
  opacSearchUrl: string;
};
/**
 * Click-to-edit hooks. Only the page editor (a client component) ever sets `RenderCtx.edit`; public pages never do, so they
 * render plain elements with no editing code. Paths are dotted addresses into a section's data, for example "cards.2.title".
 */
export type EditApi = {
  set(sectionId: string, path: string, value: unknown): void;
  pickMedia(sectionId: string, path: string, type: "image" | "file" | "video"): void;
  addItem(sectionId: string, path: string, blank: unknown): void;
  removeItem(sectionId: string, path: string, index: number): void;
  moveItem(sectionId: string, path: string, index: number, delta: -1 | 1): void;
};
export type RenderCtx = { media: Record<string, MediaInfo>; news: NewsView[]; site: SiteView; edit?: EditApi };

/** Public address of a site media file. */
export const mediaUrl = (id: string) => `/files/site/${id}`;

/** An item in the media library or the picker. `own` is false for site-wide files a HOD can use but not change. */
export type MediaListItem = MediaInfo & { createdAt: string; own: boolean };
