import clsx from "clsx";
import Link from "next/link";
import { ArrowUpRight, Download, FileText, Mail, MapPin, Phone, Clock, Search } from "lucide-react";
import { useId, type ElementType, type ReactNode } from "react";
import { isExternalHref, isSafeHref, safeHref, youtubeId } from "@/lib/cms/links";
import { mediaUrl, type MediaInfo, type RenderCtx } from "@/lib/cms/render-ctx";
import { parseSection, toAnchor, type ParsedSection, type SectionData } from "@/lib/cms/sections";
import { CARD_ICON_MAP } from "./icons";
import { AddItem, EditChip, EditNote, EditRich, EditText, ItemWrap, MediaSlot, type Ed } from "./edit-text";
import { parseInline } from "@/lib/cms/richtext";
import { Inlines, RichText } from "./rich-text";
import { SmartLink } from "./smart-link";

/*
 * Section renderers. They draw the same thing for visitors (server) and in the page editor (client). In the editor
 * `ctx.edit` is set, each renderer receives `ed`, and text, pictures and list items become click-to-edit. For visitors `ed`
 * is undefined and the output is plain elements, exactly as before.
 * Layout uses container queries (@md:, @3xl:) so the phone and desktop widths in the editor behave like real screens.
 */

const fmtDay = (iso: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" }).format(new Date(iso));
const fmtSize = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const fileKind = (mime: string) =>
  mime === "application/pdf" ? "PDF" : mime.startsWith("image/") ? "Image" : mime.startsWith("video/") ? "Video" : mime.split("/")[1]?.toUpperCase().slice(0, 12) || "File";

const wrap = "mx-auto w-full max-w-[76rem] px-4 @2xl:px-6";

/** A text field: plain element for visitors, click-to-edit in the editor. */
function Tx({
  ed,
  p,
  v,
  as: Tag = "span",
  className,
  ph = "Click to type",
  multiline,
}: {
  ed?: Ed;
  p: string;
  v: string;
  as?: ElementType;
  className?: string;
  ph?: string;
  multiline?: boolean;
}) {
  if (ed) return <EditText ed={ed} p={p} value={v} as={Tag} className={className} placeholder={ph} multiline={multiline} />;
  return <Tag className={className}>{v}</Tag>;
}

export function SectionHeading({ children, as: Tag = "h2" }: { children: ReactNode; as?: "h1" | "h2" }) {
  return (
    <div className="mb-6 max-w-3xl">
      <Tag className="section-title text-xl leading-tight font-bold text-balance text-ink @2xl:text-2xl @4xl:text-3xl">{children}</Tag>
      <span aria-hidden className="mt-3 block h-[3px] w-12 bg-orange" />
    </div>
  );
}

function Heading({ ed, v, ph = "Click to add a heading" }: { ed?: Ed; v: string; ph?: string }) {
  if (!v && !ed) return null;
  return (
    <SectionHeading>
      <Tx ed={ed} p="heading" v={v} ph={ph} />
    </SectionHeading>
  );
}

function Img({ m, alt, className, eager }: { m: MediaInfo; alt: string; className?: string; eager?: boolean }) {
  return (
    // Plain img: files are already resized to at most 2400px and served with cache headers by /files/site.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={mediaUrl(m.id)}
      alt={alt}
      width={m.width ?? undefined}
      height={m.height ?? undefined}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      className={className}
    />
  );
}

const imgOf = (ctx: RenderCtx, id: string | null | undefined) => (id && ctx.media[id]?.mime.startsWith("image/") ? ctx.media[id] : null);

// ── text ─────────────────────────────────────────────────────────

function TextSection({ d, ed }: { d: SectionData["text"]; ed?: Ed }) {
  if (!d.heading && !d.body.trim() && !ed) return null;
  return (
    <div className={clsx(wrap, "py-8 @3xl:py-10")}>
      <div className={clsx(d.panel && "rounded-[6px] border border-line bg-surface p-5 @2xl:p-8", d.align === "center" && "mx-auto text-center", "max-w-3xl")}>
        {(d.heading || ed) && (
          <div className={clsx("mb-5", d.align === "center" && "flex flex-col items-center")}>
            <Tx ed={ed} p="heading" v={d.heading} as="h2" ph="Click to add a heading" className="section-title text-xl leading-tight font-bold text-balance text-ink @2xl:text-2xl @4xl:text-3xl" />
            <span aria-hidden className="mt-3 block h-[3px] w-12 bg-orange" />
          </div>
        )}
        {ed ? <EditRich ed={ed} p="body" value={d.body} centered={d.align === "center"} /> : <RichText source={d.body} centered={d.align === "center"} />}
      </div>
    </div>
  );
}

// ── image ────────────────────────────────────────────────────────

const imageWidth = { full: "", wide: "max-w-4xl", half: "max-w-md" } as const;
function ImageSection({ d, ctx, ed }: { d: SectionData["image"]; ctx: RenderCtx; ed?: Ed }) {
  const m = imgOf(ctx, d.mediaId);
  if (!m && !ed) return null;
  const alt = d.decorative ? "" : d.alt || m?.alt || "";
  const link = safeHref(d.href);
  let pic: ReactNode;
  if (ed) {
    pic = (
      <MediaSlot ed={ed} p="mediaId" type="image" label={m ? "Change picture" : "Click to choose a picture"}>
        {m ? <Img m={m} alt={alt} className="h-auto w-full rounded-[6px] border border-line" /> : undefined}
      </MediaSlot>
    );
  } else {
    const img = <Img m={m!} alt={alt} className="h-auto w-full rounded-[6px] border border-line" />;
    pic = link ? (
      <SmartLink href={link} className="block">
        {img}
      </SmartLink>
    ) : (
      img
    );
  }
  return (
    <div className={clsx(wrap, "py-6 @3xl:py-8")}>
      <figure className={imageWidth[d.size]}>
        {pic}
        {(d.caption || ed) && <Tx ed={ed} p="caption" v={d.caption} as="figcaption" ph="Click to add a caption" className="mt-2 block text-sm text-muted" />}
      </figure>
    </div>
  );
}

// ── banner ───────────────────────────────────────────────────────

function BannerSection({ d, ctx, asH1, ed }: { d: SectionData["banner"]; ctx: RenderCtx; asH1?: boolean; ed?: Ed }) {
  const m = imgOf(ctx, d.mediaId);
  const dark = d.tone !== "light" || !!m;
  const Title = asH1 ? "h1" : "h2";
  const qid = useId();
  const opac = ctx.site.opacSearchUrl && isSafeHref(ctx.site.opacSearchUrl) && isExternalHref(ctx.site.opacSearchUrl) ? ctx.site.opacSearchUrl : null;
  const btn = d.buttonLabel && safeHref(d.buttonHref);
  const btnClass = clsx("font-ui mt-6 inline-flex min-h-11 items-center gap-2 rounded-[4px] border px-5 text-sm font-semibold", dark ? "border-white/60 text-white hover:bg-white/10" : "border-rose bg-rose text-on-rose hover:bg-rose-2");
  return (
    <div className={clsx("relative overflow-hidden", d.tone === "plum" ? "bg-[#ac3b67] text-white" : d.tone === "indigo" ? "band" : m ? "band" : "border-b border-line bg-paper-2 text-text")}>
      {m && (
        <>
          <Img m={m} alt={d.alt} eager className="absolute inset-0 h-full w-full object-cover" />
          <div aria-hidden className="absolute inset-0 bg-[#201e3e]/70" />
        </>
      )}
      {ed && <EditChip ed={ed} p="mediaId" type="image" label={m ? "Change background picture" : "Add a background picture"} className="absolute top-3 right-3" />}
      <div className={clsx(wrap, "relative py-12 @2xl:py-16 @4xl:py-24")}>
        <div className="max-w-3xl">
          {(d.title || ed) && (
            <Tx ed={ed} p="title" v={d.title} as={Title} ph="Click to add a title" className={clsx("font-display block text-3xl leading-[1.1] font-bold text-balance @2xl:text-5xl @4xl:text-6xl", dark ? "text-white" : "text-ink")} />
          )}
          {(d.text || ed) && <Tx ed={ed} p="text" v={d.text} as="p" ph="Click to add a line of text" multiline className={clsx("mt-4 max-w-2xl text-lg leading-relaxed text-pretty", dark ? "text-[#e6e7f5]" : "text-muted")} />}
          {d.search && opac && (
            <form action={opac} method="get" target="_blank" role="search" className="mt-6 max-w-2xl">
              <label htmlFor={qid} className="font-ui mb-1.5 block text-sm font-semibold">
                <Tx ed={ed} p="searchLabel" v={d.searchLabel || (ed ? "" : "Search the library catalogue")} ph="Label above the search box" />
              </label>
              <div className="flex flex-col gap-2 @md:flex-row">
                <input
                  id={qid}
                  type="search"
                  name="q"
                  required={!ed}
                  placeholder="Title, author, subject or ISBN"
                  className="min-h-12 w-full flex-1 rounded-[4px] border border-line-strong bg-white px-4 text-base text-[#25263d] placeholder:text-[#5d6079]"
                />
                <button type="submit" className="font-ui inline-flex min-h-12 items-center justify-center gap-2 rounded-[4px] bg-orange px-6 text-sm font-semibold text-[#201e3e] hover:bg-[#f08a3f]">
                  <Search aria-hidden className="size-4" />
                  Search
                  <span className="sr-only"> (opens the catalogue in a new tab)</span>
                </button>
              </div>
            </form>
          )}
          {ed ? (
            <span className={btnClass}>
              <Tx ed={ed} p="buttonLabel" v={d.buttonLabel} ph="Button text (optional)" />
            </span>
          ) : (
            btn && (
              <SmartLink href={d.buttonHref} className={btnClass}>
                {d.buttonLabel}
              </SmartLink>
            )
          )}
        </div>
      </div>
    </div>
  );
}

// ── video ────────────────────────────────────────────────────────

function VideoSection({ d, ctx, ed }: { d: SectionData["video"]; ctx: RenderCtx; ed?: Ed }) {
  let player: ReactNode = null;
  if (d.source === "youtube") {
    const id = d.youtubeUrl ? youtubeId(d.youtubeUrl) : null;
    if (id)
      player = (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${id}`}
          title={d.title || "Video"}
          loading="lazy"
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className={clsx("aspect-video w-full rounded-[6px] border border-line bg-black", ed && "pointer-events-none")}
        />
      );
  } else {
    const m = d.mediaId ? ctx.media[d.mediaId] : null;
    if (m && m.mime.startsWith("video/"))
      player = (
        <video controls preload="metadata" className="aspect-video w-full rounded-[6px] border border-line bg-black" aria-label={d.title || m.name}>
          <source src={mediaUrl(m.id)} type={m.mime} />
        </video>
      );
  }
  if (!player && !ed) return null;
  return (
    <div className={clsx(wrap, "py-8 @3xl:py-10")}>
      <figure className="max-w-4xl">
        {(d.title || ed) && <Tx ed={ed} p="title" v={d.title} as="p" ph="Click to add a title" className="font-display mb-3 block text-xl font-bold text-ink" />}
        {player ?? (
          <span className="flex aspect-video w-full items-center justify-center rounded-[6px] border-2 border-dashed border-line-strong bg-paper-2 p-4 text-center text-sm font-semibold text-muted">
            Paste a YouTube link or choose a video file in the Settings panel on the left.
          </span>
        )}
        {ed && d.source === "upload" && <EditChip ed={ed} p="mediaId" type="video" label={d.mediaId ? "Change video file" : "Choose a video file"} className="mt-2" />}
        {(d.caption || ed) && <Tx ed={ed} p="caption" v={d.caption} as="figcaption" ph="Click to add a caption" className="mt-2 block text-sm text-muted" />}
      </figure>
    </div>
  );
}

// ── gallery ──────────────────────────────────────────────────────

const galleryCols = {
  "2": "grid-cols-1 @md:grid-cols-2",
  "3": "grid-cols-2 @2xl:grid-cols-3",
  "4": "grid-cols-2 @2xl:grid-cols-3 @4xl:grid-cols-4",
} as const;
function GallerySection({ d, ctx, ed }: { d: SectionData["gallery"]; ctx: RenderCtx; ed?: Ed }) {
  const ratio = d.shape === "portrait" ? "aspect-[4/5]" : "aspect-[4/3]";
  const items = d.images.map((i, idx) => ({ i, idx, m: imgOf(ctx, i.mediaId) })).filter((x) => x.m);
  if (!items.length && !ed) return null;
  return (
    <div className={clsx(wrap, "py-8 @3xl:py-10")}>
      <Heading ed={ed} v={d.heading} />
      <ul className={clsx("grid gap-3 @2xl:gap-4", galleryCols[d.columns])}>
        {items.map(({ i, idx, m }) => (
          <li key={i.mediaId + (i.caption ?? "") + idx}>
            {ed ? (
              <ItemWrap ed={ed} p="images" index={idx} count={d.images.length}>
                <figure>
                  <MediaSlot ed={ed} p={`images.${idx}.mediaId`} type="image" label="Change picture">
                    <Img m={m!} alt={i.alt || m!.alt} className={clsx(ratio, "h-auto w-full rounded-[6px] border border-line object-cover object-top")} />
                  </MediaSlot>
                  <Tx ed={ed} p={`images.${idx}.caption`} v={i.caption ?? ""} as="figcaption" ph="Caption" className="mt-1.5 block text-sm text-muted" />
                </figure>
              </ItemWrap>
            ) : (
              <figure>
                <a href={mediaUrl(m!.id)} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-[6px] border border-line">
                  <Img m={m!} alt={i.alt || m!.alt} className={clsx(ratio, "h-auto w-full object-cover object-top")} />
                  <span className="sr-only">Open the full size picture in a new tab</span>
                </a>
                {i.caption && <figcaption className="mt-1.5 text-sm text-muted">{i.caption}</figcaption>}
              </figure>
            )}
          </li>
        ))}
      </ul>
      {ed && <EditChip ed={ed} p="images" type="image" label="Add pictures" className="mt-3" />}
    </div>
  );
}

// ── cards ────────────────────────────────────────────────────────

const cardCols = {
  "2": "grid-cols-1 @xl:grid-cols-2",
  "3": "grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3",
  "4": "grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-4",
} as const;
const BLANK_CARD = { title: "New card", text: "", href: "", icon: null, mediaId: null, alt: "" };
function CardsSection({ d, ctx, ed }: { d: SectionData["cards"]; ctx: RenderCtx; ed?: Ed }) {
  const cards = d.cards.map((c, idx) => ({ c, idx })).filter(({ c }) => ed || c.title || c.text);
  if (!cards.length && !d.heading && !ed) return null;
  return (
    <div className={clsx(wrap, "py-8 @3xl:py-10")}>
      <Heading ed={ed} v={d.heading} />
      {(d.intro || ed) && <Tx ed={ed} p="intro" v={d.intro} as="p" ph="Click to add an introduction (optional)" multiline className="-mt-2 mb-6 block max-w-3xl text-muted" />}
      <ul className={clsx("grid gap-3 @2xl:gap-4", cardCols[d.columns])}>
        {cards.map(({ c, idx }) => {
          const Icon = c.icon ? CARD_ICON_MAP[c.icon] : null;
          const m = imgOf(ctx, c.mediaId);
          const link = safeHref(c.href);
          const body = (
            <>
              {m && <Img m={m} alt={c.alt || m.alt} className="mb-4 aspect-[16/9] h-auto w-full rounded-[4px] bg-white object-contain" />}
              {Icon && !m && (
                <span className="mb-4 flex size-11 items-center justify-center rounded-[4px] bg-rose-soft text-rose">
                  <Icon aria-hidden className="size-5" />
                </span>
              )}
              <span className="flex items-start justify-between gap-2">
                <Tx ed={ed} p={`cards.${idx}.title`} v={c.title} ph="Card title" className="font-display text-lg leading-snug font-bold text-ink group-hover:text-rose" />
                {link && isExternalHref(link) && !ed && <ArrowUpRight aria-hidden className="mt-1 size-4 shrink-0 text-muted" />}
              </span>
              {(c.text || ed) && <Tx ed={ed} p={`cards.${idx}.text`} v={c.text} ph="Short description" multiline className="mt-1.5 block text-[0.95rem] leading-relaxed text-muted" />}
            </>
          );
          return (
            <li key={idx} className="flex">
              {ed ? (
                <ItemWrap ed={ed} p="cards" index={idx} count={d.cards.length} className="flex w-full">
                  <div className="w-full rounded-[6px] border border-line bg-surface p-5">{body}</div>
                </ItemWrap>
              ) : link ? (
                <SmartLink href={link} className="group block w-full rounded-[6px] border border-line bg-surface p-5 transition-colors hover:border-rose">
                  {body}
                </SmartLink>
              ) : (
                <div className="w-full rounded-[6px] border border-line bg-surface p-5">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      {ed && <AddItem ed={ed} p="cards" blank={BLANK_CARD} label="Add a card" />}
    </div>
  );
}

// ── links ────────────────────────────────────────────────────────

const linkCols = { "1": "", "2": "@2xl:grid-cols-2", "3": "@2xl:grid-cols-2 @4xl:grid-cols-3" } as const;
const BLANK_LINK = { label: "New link", href: "", note: "" };
function LinksSection({ d, ed }: { d: SectionData["links"]; ed?: Ed }) {
  const items = d.links.map((l, idx) => ({ l, idx })).filter(({ l }) => ed || l.label);
  if (!items.length && !ed) return null;
  return (
    <div className={clsx(wrap, "py-8 @3xl:py-10")}>
      <Heading ed={ed} v={d.heading} />
      <ul className={clsx("grid grid-cols-1 gap-x-8", linkCols[d.columns])}>
        {items.map(({ l, idx }) => (
          <li key={idx} className="border-b border-line">
            {ed ? (
              <ItemWrap ed={ed} p="links" index={idx} count={d.links.length} className="min-h-11 py-2.5">
                <span className="block">
                  <Tx ed={ed} p={`links.${idx}.label`} v={l.label} ph="Link name" className="font-ui text-[0.95rem] font-semibold text-ink" />
                  <Tx ed={ed} p={`links.${idx}.note`} v={l.note} ph="Short note (optional)" className="block text-sm text-muted" />
                  <span className="mt-0.5 block truncate text-xs text-muted">{l.href ? `Goes to ${l.href}` : "No address yet. Set it in the Settings panel."}</span>
                </span>
              </ItemWrap>
            ) : (
              <SmartLink href={l.href} className="group flex min-h-11 items-center justify-between gap-3 py-2.5">
                <span>
                  <span className="font-ui text-[0.95rem] font-semibold text-ink group-hover:text-rose">{l.label}</span>
                  {l.note && <span className="block text-sm text-muted">{l.note}</span>}
                </span>
                {isExternalHref(l.href) && <ArrowUpRight aria-hidden className="size-4 shrink-0 text-muted" />}
              </SmartLink>
            )}
          </li>
        ))}
      </ul>
      {ed && <AddItem ed={ed} p="links" blank={BLANK_LINK} label="Add a link" />}
    </div>
  );
}

// ── notices ──────────────────────────────────────────────────────

const BLANK_NOTICE = { title: "New notice", date: "", href: "" };
function NoticesSection({ d, ctx, ed }: { d: SectionData["notices"]; ctx: RenderCtx; ed?: Ed }) {
  const manual = d.source === "manual";
  const rows = !manual
    ? ctx.news.slice(0, d.limit).map((n) => ({ key: n.id, idx: -1, title: n.title, date: fmtDay(n.eventDate), href: n.href, body: n.body }))
    : d.items
        .map((n, idx) => ({ key: String(idx), idx, title: n.title, date: n.date, href: n.href, body: "" }))
        .filter((n) => ed || n.title)
        .slice(0, ed ? 40 : d.limit);
  return (
    <div className={clsx(wrap, "py-8 @3xl:py-10")}>
      <Heading ed={ed} v={d.heading} />
      {rows.length === 0 ? (
        <p className="rounded-[6px] border border-dashed border-line-strong bg-surface p-5 text-muted">There is nothing new to show right now. Please check again soon.</p>
      ) : (
        <ul className="divide-y divide-line rounded-[6px] border border-line bg-surface">
          {rows.map((r) => (
            <li key={r.key} className="grid gap-1 px-4 py-4 @xl:grid-cols-[9rem_1fr] @xl:gap-5">
              {ed && manual ? (
                <>
                  <Tx ed={ed} p={`items.${r.idx}.date`} v={r.date} ph="Date" className="font-ui text-sm font-semibold text-rose tabular-nums" />
                  <ItemWrap ed={ed} p="items" index={r.idx} count={d.items.length}>
                    <Tx ed={ed} p={`items.${r.idx}.title`} v={r.title} as="p" ph="Notice" className="font-display block text-lg leading-snug font-bold text-ink" />
                  </ItemWrap>
                </>
              ) : (
                <>
                  <p className="font-ui text-sm font-semibold text-rose tabular-nums">{r.date}</p>
                  <div>
                    <p className="font-display text-lg leading-snug font-bold text-ink">
                      {!ed && safeHref(r.href) ? (
                        <SmartLink href={r.href} className="hover:text-rose hover:underline">
                          {r.title}
                        </SmartLink>
                      ) : (
                        r.title
                      )}
                    </p>
                    {r.body && <p className="mt-1 text-[0.95rem] leading-relaxed text-muted">{r.body}</p>}
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {ed && manual && <AddItem ed={ed} p="items" blank={BLANK_NOTICE} label="Add a notice" />}
      {ed && !manual && (
        <EditNote>
          These come from <Link href="/dashboard/site/news" className="underline">News and events</Link> and update by themselves. To type your own notices here instead, change the source in the Settings panel.
        </EditNote>
      )}
    </div>
  );
}

// ── file ─────────────────────────────────────────────────────────

function FileSection({ d, ctx, ed }: { d: SectionData["file"]; ctx: RenderCtx; ed?: Ed }) {
  const m = d.mediaId ? ctx.media[d.mediaId] : null;
  if (!m && !ed) return null;
  const url = m ? mediaUrl(m.id) : "";
  const isImg = !!m?.mime.startsWith("image/");
  return (
    <div className={clsx(wrap, "py-6 @3xl:py-8")}>
      <div className="flex max-w-3xl flex-col gap-4 rounded-[6px] border border-line bg-surface p-5 @xl:flex-row @xl:items-center">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-[4px] bg-rose-soft text-rose">
          <FileText aria-hidden className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <Tx ed={ed} p="title" v={d.title || (ed ? "" : m?.name ?? "")} as="p" ph="Click to add a title" className="font-display block text-lg leading-snug font-bold break-words text-ink" />
          {(d.description || ed) && <Tx ed={ed} p="description" v={d.description} as="p" ph="Short description (optional)" className="mt-0.5 block text-[0.95rem] text-muted" />}
          {m && (
            <p className="font-ui mt-1 text-xs text-muted">
              {fileKind(m.mime)}, {fmtSize(m.size)}
            </p>
          )}
        </div>
        {ed ? (
          <EditChip ed={ed} p="mediaId" type="file" label={m ? "Change file" : "Choose a file"} />
        ) : (
          m && (
            <div className="flex flex-wrap gap-2">
              {(m.mime === "application/pdf" || isImg) && (
                <a href={url} target="_blank" rel="noopener noreferrer" className="font-ui inline-flex min-h-11 items-center justify-center rounded-[4px] border border-rose bg-rose px-4 text-sm font-semibold text-on-rose hover:bg-rose-2">
                  Open<span className="sr-only"> {d.title || m.name} in a new tab</span>
                </a>
              )}
              <a href={url} download={m.name} className="font-ui inline-flex min-h-11 items-center justify-center gap-2 rounded-[4px] border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-paper-2">
                <Download aria-hidden className="size-4" />
                Download<span className="sr-only"> {d.title || m.name}</span>
              </a>
            </div>
          )
        )}
      </div>
    </div>
  );
}

// ── button ───────────────────────────────────────────────────────

function ButtonSection({ d, ed }: { d: SectionData["button"]; ed?: Ed }) {
  if (!d.label && !ed) return null;
  const cls = clsx(
    "font-ui inline-flex min-h-11 items-center justify-center gap-2 rounded-[4px] border px-6 text-sm font-semibold",
    d.variant === "primary" ? "border-rose bg-rose text-on-rose hover:bg-rose-2" : "border-line-strong bg-surface text-ink hover:bg-paper-2",
  );
  return (
    <div className={clsx(wrap, "py-5 @3xl:py-6", d.align === "center" && "text-center")}>
      {ed ? (
        <span className={cls}>
          <Tx ed={ed} p="label" v={d.label} ph="Button text" />
        </span>
      ) : (
        <SmartLink href={d.href} newTab={d.newTab} className={cls}>
          {d.label}
        </SmartLink>
      )}
      {ed && <span className="mt-1.5 block truncate text-xs text-muted">{d.href ? `Goes to ${d.href}` : "No address yet. Set it in the Settings panel."}</span>}
    </div>
  );
}

// ── contact ──────────────────────────────────────────────────────

function ContactSection({ d, ctx, ed }: { d: SectionData["contact"]; ctx: RenderCtx; ed?: Ed }) {
  const own = !!ed && !d.useSite; // editing the block's own details
  const email = d.useSite ? ctx.site.email : d.email;
  const phone = d.useSite ? ctx.site.phone : d.phone;
  const address = d.useSite ? ctx.site.address : own ? d.address : d.address.filter(Boolean);
  const hours = d.useSite ? ctx.site.hours : own ? d.hours : d.hours.filter((h) => h.days || h.time);
  const map = safeHref(d.mapUrl);
  return (
    <div className={clsx(wrap, "py-8 @3xl:py-10")}>
      <Heading ed={ed} v={d.heading} />
      <div className="grid gap-4 @3xl:grid-cols-2">
        <div className="space-y-4 rounded-[6px] border border-line bg-surface p-5 @2xl:p-6">
          {(email || own) && (
            <p className="flex gap-3">
              <Mail aria-hidden className="mt-1 size-5 shrink-0 text-rose" />
              {own ? <Tx ed={ed} p="email" v={d.email} ph="Email address" className="break-all text-ink" /> : (
                <a href={`mailto:${email}`} className="break-all text-ink underline underline-offset-2 hover:text-rose">
                  {email}
                </a>
              )}
            </p>
          )}
          {(phone || own) && (
            <p className="flex gap-3">
              <Phone aria-hidden className="mt-1 size-5 shrink-0 text-rose" />
              {own ? <Tx ed={ed} p="phone" v={d.phone} ph="Phone number" className="text-ink" /> : (
                <a href={`tel:${phone.replace(/[^0-9+]/g, "")}`} className="text-ink underline underline-offset-2 hover:text-rose">
                  {phone}
                </a>
              )}
            </p>
          )}
          {(address.length > 0 || own) && (
            <div className="flex gap-3">
              <MapPin aria-hidden className="mt-1 size-5 shrink-0 text-rose" />
              <span className="min-w-0 flex-1">
                {own
                  ? address.map((l, i) => (
                      <ItemWrap key={i} ed={ed!} p="address" index={i} count={address.length}>
                        <Tx ed={ed} p={`address.${i}`} v={l} ph="Address line" className="block" />
                      </ItemWrap>
                    ))
                  : address.map((l) => (
                      <span key={l} className="block">
                        {l}
                      </span>
                    ))}
                {own && <AddItem ed={ed!} p="address" blank="" label="Add an address line" />}
                {map && !ed && (
                  <SmartLink href={map} className="mt-1 inline-block text-sm text-rose underline underline-offset-2">
                    Open the map
                  </SmartLink>
                )}
              </span>
            </div>
          )}
        </div>
        {(hours.length > 0 || own) && (
          <div className="rounded-[6px] border border-line bg-surface p-5 @2xl:p-6">
            <p className="flex items-center gap-2">
              <Clock aria-hidden className="size-5 text-rose" />
              <span className="font-display text-lg font-bold text-ink">Opening hours</span>
            </p>
            <dl className="mt-3 space-y-2">
              {hours.map((h, i) => (
                <div key={i} className="flex justify-between gap-4 border-b border-line pb-2 last:border-0 last:pb-0">
                  {own ? (
                    <ItemWrap ed={ed!} p="hours" index={i} count={hours.length} className="flex w-full justify-between gap-4">
                      <dt className="text-muted">
                        <Tx ed={ed} p={`hours.${i}.days`} v={h.days} ph="Days" />
                      </dt>
                      <dd className="font-ui font-semibold text-ink tabular-nums">
                        <Tx ed={ed} p={`hours.${i}.time`} v={h.time} ph="Time" />
                      </dd>
                    </ItemWrap>
                  ) : (
                    <>
                      <dt className="text-muted">{h.days}</dt>
                      <dd className="font-ui font-semibold text-ink tabular-nums">{h.time}</dd>
                    </>
                  )}
                </div>
              ))}
            </dl>
            {own && <AddItem ed={ed!} p="hours" blank={{ days: "", time: "" }} label="Add opening hours" />}
          </div>
        )}
      </div>
      {ed && d.useSite && <EditNote>This block shows the library contact details from Site settings. To type different details here, untick &quot;Use the site contact details&quot; in the Settings panel.</EditNote>}
    </div>
  );
}

// ── table ────────────────────────────────────────────────────────

/** Accessible data table: caption, column headers (scope="col"), optional row headers (scope="row"), scrolls sideways on small screens. */
function TableSection({ d, ed }: { d: SectionData["table"]; ed?: Ed }) {
  if (!d.columns.some((c) => c.trim()) && !d.rows.length && !ed) return null;
  return (
    <div className={clsx(wrap, "py-8 @3xl:py-10")}>
      <Heading ed={ed} v={d.heading} />
      <div tabIndex={0} role="region" aria-label={d.heading || d.caption || "Table"} className="max-w-full overflow-x-auto rounded-[6px] border border-line bg-surface focus-visible:outline-2">
        <table className="w-full min-w-[32rem] border-collapse text-left text-[0.95rem]">
          {d.caption && <caption className="border-b border-line bg-paper-2 px-4 py-2.5 text-left text-sm text-muted">{d.caption}</caption>}
          <thead>
            <tr className="bg-paper-2">
              {d.columns.map((c, i) => (
                <th key={i} scope="col" className="font-ui border-b border-line-strong px-4 py-2.5 align-bottom text-sm font-semibold text-ink">
                  <Inlines nodes={parseInline(c)} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {d.rows.map((r, ri) => (
              <tr key={ri} className="align-top even:bg-paper/60">
                {r.map((cell, ci) =>
                  ci === 0 && d.rowHeaders ? (
                    <th key={ci} scope="row" className="px-4 py-2.5 font-semibold text-ink">
                      <Inlines nodes={parseInline(cell)} />
                    </th>
                  ) : (
                    <td key={ci} className="px-4 py-2.5 text-text">
                      <Inlines nodes={parseInline(cell)} />
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {ed && <EditNote>Edit the cells in the Settings panel on the left.</EditNote>}
    </div>
  );
}

// ── dispatcher ───────────────────────────────────────────────────

/** Validates again at render time; a section that does not pass its schema draws nothing. */
export function SectionView({ section, ctx, asH1 }: { section: ParsedSection | { id: string; type: string; hidden?: boolean; data: unknown }; ctx: RenderCtx; asH1?: boolean }) {
  const r = parseSection(section);
  if (!r.ok) return ctx.edit ? <p className="mx-auto max-w-[76rem] px-4 py-6 text-sm font-semibold text-[#a4262c]">This section has a problem: {r.error}</p> : null;
  const s = r.section;
  const ed: Ed | undefined = ctx.edit ? { api: ctx.edit, id: s.id } : undefined;
  switch (s.type) {
    case "text":
      return <TextSection d={s.data} ed={ed} />;
    case "image":
      return <ImageSection d={s.data} ctx={ctx} ed={ed} />;
    case "banner":
      return <BannerSection d={s.data} ctx={ctx} asH1={asH1} ed={ed} />;
    case "video":
      return <VideoSection d={s.data} ctx={ctx} ed={ed} />;
    case "gallery":
      return <GallerySection d={s.data} ctx={ctx} ed={ed} />;
    case "cards":
      return <CardsSection d={s.data} ctx={ctx} ed={ed} />;
    case "links":
      return <LinksSection d={s.data} ed={ed} />;
    case "notices":
      return <NoticesSection d={s.data} ctx={ctx} ed={ed} />;
    case "file":
      return <FileSection d={s.data} ctx={ctx} ed={ed} />;
    case "button":
      return <ButtonSection d={s.data} ed={ed} />;
    case "contact":
      return <ContactSection d={s.data} ctx={ctx} ed={ed} />;
    case "table":
      return <TableSection d={s.data} ed={ed} />;
  }
}

/**
 * The body of a page: optional title header, then the sections. When the first section is a banner its title is the
 * page heading (h1) and no separate header is drawn.
 */
export function PageBody({
  title,
  crumbs,
  sections,
  ctx,
  renderSection,
  autoNews,
  titleEd,
}: {
  title: string;
  crumbs?: { label: string; href?: string }[];
  sections: { id: string; type: string; hidden?: boolean; data: unknown }[];
  ctx: RenderCtx;
  /** Editor wraps each section (selection outline, toolbar). */
  renderSection?: (s: { id: string; type: string; hidden?: boolean }, node: ReactNode) => ReactNode;
  /** Home page: show news and events even when the page has no notice list section. */
  autoNews?: boolean;
  /** Editor: makes the page title click-to-edit. */
  titleEd?: Ed;
}) {
  // the editor also shows hidden sections (dimmed) so they can be shown again
  const visible = ctx.edit ? sections : sections.filter((s) => !s.hidden);
  const live = visible.filter((s) => !s.hidden);
  const firstIsBanner = live[0]?.type === "banner" && !!(live[0].data as { title?: string })?.title && visible[0] === live[0];
  const hasNews = live.some((s) => s.type === "notices" && (s.data as { source?: string })?.source !== "manual");
  const show = (s: { id: string; type: string; hidden?: boolean }, node: ReactNode) => (renderSection ? renderSection(s, node) : node);
  // in-page link targets: each section may carry an anchorId; the first section to claim a name keeps it
  const anchors = new Map<string, string>();
  const taken = new Set<string>();
  for (const s of visible) {
    const a = toAnchor(String((s.data as { anchorId?: unknown } | null)?.anchorId ?? ""));
    if (a && !taken.has(a)) {
      taken.add(a);
      anchors.set(s.id, a);
    }
  }
  return (
    <div className="@container">
      {!firstIsBanner && (
        <div className="border-b border-line bg-surface">
          <div className={clsx(wrap, "py-8 @3xl:py-12")}>
            {crumbs && crumbs.length > 0 && (
              <nav aria-label="Breadcrumb" className="mb-4">
                <ol className="font-ui flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                  {crumbs.map((c, i) => (
                    <li key={i} className="flex items-center gap-2">
                      {i > 0 && <span aria-hidden>/</span>}
                      {c.href ? (
                        <SmartLink href={c.href} className="hover:text-ink hover:underline">
                          {c.label}
                        </SmartLink>
                      ) : (
                        <span>{c.label}</span>
                      )}
                    </li>
                  ))}
                  <li className="flex items-center gap-2" aria-current="page">
                    <span aria-hidden>/</span>
                    <span className="text-ink">{title}</span>
                  </li>
                </ol>
              </nav>
            )}
            <Tx ed={titleEd} p="title" v={title} as="h1" ph="Click to add the page title" className="font-display block text-3xl leading-tight font-bold text-balance text-ink @3xl:text-5xl" />
          </div>
        </div>
      )}
      {visible.length === 0 && (
        <div className={clsx(wrap, "py-12")}>
          <p className="rounded-[6px] border border-dashed border-line-strong bg-surface p-6 text-muted">This page has no content yet.</p>
        </div>
      )}
      <div className="pb-8">
        {visible.map((s, i) => (
          <div key={s.id} data-section-id={s.id} id={anchors.get(s.id)} className={anchors.has(s.id) ? "scroll-mt-24" : undefined}>
            {show(s, <SectionView section={s} ctx={ctx} asH1={i === 0 && firstIsBanner} />)}
          </div>
        ))}
        {autoNews && !hasNews && ctx.news.length > 0 && (
          <NoticesSection d={{ anchorId: "", heading: "News and events", source: "news", limit: 6, items: [] }} ctx={{ ...ctx, edit: undefined }} />
        )}
      </div>
    </div>
  );
}
