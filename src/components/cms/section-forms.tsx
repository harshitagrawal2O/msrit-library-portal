"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui";
import { CARD_ICON_LABEL } from "@/components/public/icons";
import type { MediaInfo } from "@/lib/cms/render-ctx";
import { CARD_ICONS, toAnchor, type SectionData, type SectionType } from "@/lib/cms/sections";
import { youtubeId } from "@/lib/cms/links";
import { MediaPicker, MediaThumb } from "./media-picker";
import { AreaField, CheckField, LinkField, MediaField, Repeater, RichTextField, SelectField, TextField, IconBtn } from "./fields";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";

type Common = { media: Record<string, MediaInfo>; onMedia: (m: MediaInfo) => void };
type FormProps<T extends SectionType> = { data: SectionData[T]; set: (patch: Partial<SectionData[T]>) => void } & Common;

/** Choose a picture and remember its details so the preview can draw it. */
const pickImage = (set: (m: MediaInfo | null) => void, onMedia: (m: MediaInfo) => void) => (m: MediaInfo | null) => {
  if (m) onMedia(m);
  set(m);
};

function TextForm({ data, set }: FormProps<"text">) {
  return (
    <>
      <TextField label="Heading" value={data.heading} onChange={(v) => set({ heading: v })} maxLength={160} hint="Optional. Shown above the text." />
      <RichTextField label="Text" value={data.body} onChange={(v) => set({ body: v })} />
      <SelectField label="Alignment" value={data.align} onChange={(v) => set({ align: v })} options={[{ value: "left", label: "Left" }, { value: "center", label: "Centred" }]} />
      <CheckField label="Show on a white panel with a border" checked={data.panel} onChange={(v) => set({ panel: v })} />
    </>
  );
}

function ImageForm({ data, set, media, onMedia }: FormProps<"image">) {
  const m = data.mediaId ? media[data.mediaId] : null;
  return (
    <>
      <MediaField
        label="Picture"
        value={data.mediaId}
        media={media}
        optional={false}
        onChange={pickImage((x) => set(x ? { mediaId: x.id, alt: data.alt || x.alt } : { mediaId: null }), onMedia)}
      />
      <TextField
        label="Describe the picture (alt text)"
        value={data.alt}
        onChange={(v) => set({ alt: v })}
        maxLength={300}
        disabled={data.decorative}
        hint={m?.alt && !data.alt ? `The library description is: ${m.alt}` : "Required. A few words for people who cannot see the picture."}
        aria-required={!data.decorative}
      />
      <CheckField label="This picture is only decoration" checked={data.decorative} onChange={(v) => set({ decorative: v })} />
      <TextField label="Caption" value={data.caption} onChange={(v) => set({ caption: v })} maxLength={300} />
      <LinkField label="Link (optional)" value={data.href} onChange={(v) => set({ href: v })} />
      <SelectField label="Size" value={data.size} onChange={(v) => set({ size: v })} options={[{ value: "wide", label: "Wide" }, { value: "full", label: "Full width" }, { value: "half", label: "Small" }]} />
    </>
  );
}

function BannerForm({ data, set, media, onMedia }: FormProps<"banner">) {
  return (
    <>
      <TextField label="Title" value={data.title} onChange={(v) => set({ title: v })} maxLength={200} />
      <AreaField label="Short text" value={data.text} onChange={(v) => set({ text: v })} maxLength={600} />
      <MediaField label="Background picture (optional)" value={data.mediaId} media={media} onChange={pickImage((x) => set({ mediaId: x?.id ?? null, alt: x ? data.alt || x.alt : "" }), onMedia)} />
      {data.mediaId && <TextField label="Describe the picture (alt text)" value={data.alt} onChange={(v) => set({ alt: v })} hint="Leave empty if the picture is only decoration." />}
      <SelectField label="Colour (when there is no picture)" value={data.tone} onChange={(v) => set({ tone: v })} options={[{ value: "indigo", label: "Indigo" }, { value: "plum", label: "Plum" }, { value: "light", label: "Light" }]} />
      <CheckField label="Show the catalogue search box" checked={data.search} onChange={(v) => set({ search: v })} hint="Opens the library catalogue (OPAC) in a new tab. The address is set in Site settings." />
      {data.search && <TextField label="Search box label" value={data.searchLabel} onChange={(v) => set({ searchLabel: v })} maxLength={80} />}
      <TextField label="Button text (optional)" value={data.buttonLabel} onChange={(v) => set({ buttonLabel: v })} maxLength={60} />
      {data.buttonLabel && <LinkField label="Button link" value={data.buttonHref} onChange={(v) => set({ buttonHref: v })} />}
    </>
  );
}

function VideoForm({ data, set, media, onMedia }: FormProps<"video">) {
  const bad = data.source === "youtube" && data.youtubeUrl.trim() !== "" && !youtubeId(data.youtubeUrl);
  return (
    <>
      <SelectField label="Video from" value={data.source} onChange={(v) => set({ source: v })} options={[{ value: "youtube", label: "A YouTube link" }, { value: "upload", label: "An uploaded video file (MP4)" }]} />
      {data.source === "youtube" ? (
        <div>
          <TextField label="YouTube link" value={data.youtubeUrl} onChange={(v) => set({ youtubeUrl: v })} maxLength={500} inputMode="url" hint="Paste the address from the YouTube share button." />
          {bad && <p role="alert" className="mt-1.5 text-sm font-medium text-[#a4262c]">This is not a YouTube link.</p>}
        </div>
      ) : (
        <MediaField label="Video file" value={data.mediaId} media={media} type="video" onChange={pickImage((x) => set({ mediaId: x?.id ?? null }), onMedia)} />
      )}
      <TextField label="Title" value={data.title} onChange={(v) => set({ title: v })} maxLength={200} hint="Read aloud by screen readers." />
      <TextField label="Caption" value={data.caption} onChange={(v) => set({ caption: v })} maxLength={300} />
    </>
  );
}

function GalleryForm({ data, set, media, onMedia }: FormProps<"gallery">) {
  const [open, setOpen] = useState(false);
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= data.images.length) return;
    const next = [...data.images];
    [next[i], next[j]] = [next[j], next[i]];
    set({ images: next });
  };
  return (
    <>
      <TextField label="Heading" value={data.heading} onChange={(v) => set({ heading: v })} maxLength={160} />
      <SelectField label="Pictures per row" value={data.columns} onChange={(v) => set({ columns: v })} options={[{ value: "2", label: "2" }, { value: "3", label: "3" }, { value: "4", label: "4" }]} />
      <SelectField label="Picture shape" value={data.shape} onChange={(v) => set({ shape: v })} options={[{ value: "landscape", label: "Wide (4:3)" }, { value: "portrait", label: "Portrait (4:5), for people" }]} />
      <ol className="space-y-2">
        {data.images.map((img, i) => {
          const m = media[img.mediaId];
          return (
            <li key={img.mediaId + i} className="rounded-[6px] border border-line bg-paper p-3">
              <div className="flex gap-3">
                {m ? <MediaThumb m={m} className="size-16 shrink-0 rounded-[4px]" /> : <span className="flex size-16 shrink-0 items-center justify-center rounded-[4px] border border-dashed border-line-strong text-xs text-muted">Missing</span>}
                <div className="min-w-0 flex-1 space-y-2">
                  <TextField label={`Picture ${i + 1} description`} value={img.alt} onChange={(v) => set({ images: data.images.map((x, k) => (k === i ? { ...x, alt: v } : x)) })} />
                  <TextField label="Caption" value={img.caption} onChange={(v) => set({ images: data.images.map((x, k) => (k === i ? { ...x, caption: v } : x)) })} />
                </div>
              </div>
              <div className="mt-1 flex justify-end">
                <IconBtn label={`Move picture ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp aria-hidden className="size-4" />
                </IconBtn>
                <IconBtn label={`Move picture ${i + 1} down`} disabled={i === data.images.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown aria-hidden className="size-4" />
                </IconBtn>
                <IconBtn label={`Remove picture ${i + 1}`} onClick={() => set({ images: data.images.filter((_, k) => k !== i) })}>
                  <Trash2 aria-hidden className="size-4" />
                </IconBtn>
              </div>
            </li>
          );
        })}
      </ol>
      {data.images.length < 24 && (
        <Button type="button" variant="secondary" className="min-h-9 px-3 py-1.5 text-xs" onClick={() => setOpen(true)}>
          Add pictures
        </Button>
      )}
      <MediaPicker
        open={open}
        onClose={() => setOpen(false)}
        type="image"
        multiple
        onPick={(items) => {
          items.forEach(onMedia);
          set({ images: [...data.images, ...items.map((m) => ({ mediaId: m.id, alt: m.alt, caption: "" }))].slice(0, 24) });
        }}
      />
    </>
  );
}

function CardsForm({ data, set, media, onMedia }: FormProps<"cards">) {
  return (
    <>
      <TextField label="Heading" value={data.heading} onChange={(v) => set({ heading: v })} maxLength={160} />
      <AreaField label="Introduction (optional)" value={data.intro} onChange={(v) => set({ intro: v })} rows={2} />
      <SelectField label="Cards per row" value={data.columns} onChange={(v) => set({ columns: v })} options={[{ value: "2", label: "2" }, { value: "3", label: "3" }, { value: "4", label: "4" }]} />
      <Repeater
        label="Cards"
        itemName="card"
        addLabel="Add a card"
        items={data.cards}
        max={24}
        onChange={(cards) => set({ cards })}
        makeNew={() => ({ title: "New card", text: "", href: "", icon: "book" as const, mediaId: null, alt: "" })}
        summary={(c) => c.title}
        render={(c, p) => (
          <>
            <TextField label="Title" value={c.title} onChange={(v) => p({ title: v })} maxLength={160} />
            <AreaField label="Text" value={c.text} onChange={(v) => p({ text: v })} rows={2} />
            <LinkField value={c.href} onChange={(v) => p({ href: v })} />
            <SelectField
              label="Icon"
              value={c.icon ?? ""}
              onChange={(v) => p({ icon: (v || null) as typeof c.icon })}
              options={[{ value: "", label: "No icon" }, ...CARD_ICONS.map((i) => ({ value: i as string, label: CARD_ICON_LABEL[i] }))]}
            />
            <MediaField label="Picture (instead of an icon)" value={c.mediaId} media={media} onChange={pickImage((x) => p({ mediaId: x?.id ?? null, alt: x ? c.alt || x.alt : "" }), onMedia)} />
            {c.mediaId && <TextField label="Describe the picture (alt text)" value={c.alt} onChange={(v) => p({ alt: v })} />}
          </>
        )}
      />
    </>
  );
}

function LinksForm({ data, set }: FormProps<"links">) {
  return (
    <>
      <TextField label="Heading" value={data.heading} onChange={(v) => set({ heading: v })} maxLength={160} />
      <SelectField label="Columns" value={data.columns} onChange={(v) => set({ columns: v })} options={[{ value: "1", label: "1" }, { value: "2", label: "2" }, { value: "3", label: "3" }]} />
      <Repeater
        label="Links"
        itemName="link"
        addLabel="Add a link"
        items={data.links}
        max={60}
        onChange={(links) => set({ links })}
        makeNew={() => ({ label: "Link name", href: "", note: "" })}
        summary={(l) => l.label}
        render={(l, p) => (
          <>
            <TextField label="Link text" value={l.label} onChange={(v) => p({ label: v })} maxLength={160} />
            <LinkField value={l.href} onChange={(v) => p({ href: v })} />
            <TextField label="Small note (optional)" value={l.note} onChange={(v) => p({ note: v })} maxLength={200} />
          </>
        )}
      />
    </>
  );
}

function NoticesForm({ data, set }: FormProps<"notices">) {
  return (
    <>
      <TextField label="Heading" value={data.heading} onChange={(v) => set({ heading: v })} maxLength={160} />
      <SelectField
        label="Show"
        value={data.source}
        onChange={(v) => set({ source: v })}
        options={[{ value: "news", label: "News and events from the news manager" }, { value: "manual", label: "Notices typed in here" }]}
      />
      <TextField label="Most items to show" type="number" min={1} max={20} value={String(data.limit)} onChange={(v) => set({ limit: Math.min(20, Math.max(1, Number(v) || 1)) })} />
      {data.source === "news" ? (
        <p className="text-sm text-muted">
          Items come from the{" "}
          <Link href="/dashboard/site/news" className="text-rose underline" target="_blank">
            news and events manager
          </Link>
          . Items past their end date are hidden automatically.
        </p>
      ) : (
        <Repeater
          label="Notices"
          itemName="notice"
          addLabel="Add a notice"
          items={data.items}
          max={40}
          onChange={(items) => set({ items })}
          makeNew={() => ({ title: "New notice", date: "", href: "" })}
          summary={(n) => n.title}
          render={(n, p) => (
            <>
              <TextField label="Notice" value={n.title} onChange={(v) => p({ title: v })} maxLength={200} />
              <TextField label="Date (as you want it shown)" value={n.date} onChange={(v) => p({ date: v })} maxLength={40} />
              <LinkField value={n.href} onChange={(v) => p({ href: v })} />
            </>
          )}
        />
      )}
    </>
  );
}

function FileForm({ data, set, media, onMedia }: FormProps<"file">) {
  return (
    <>
      <MediaField label="File" value={data.mediaId} media={media} type="all" optional={false} onChange={pickImage((x) => set({ mediaId: x?.id ?? null }), onMedia)} />
      <TextField label="Title" value={data.title} onChange={(v) => set({ title: v })} maxLength={200} hint="Leave empty to show the file name." />
      <AreaField label="Short description (optional)" value={data.description} onChange={(v) => set({ description: v })} maxLength={500} rows={2} />
    </>
  );
}

function ButtonForm({ data, set }: FormProps<"button">) {
  return (
    <>
      <TextField label="Button text" value={data.label} onChange={(v) => set({ label: v })} maxLength={80} />
      <LinkField label="Goes to" value={data.href} onChange={(v) => set({ href: v })} />
      <SelectField label="Style" value={data.variant} onChange={(v) => set({ variant: v })} options={[{ value: "primary", label: "Plum, filled" }, { value: "secondary", label: "Outlined" }]} />
      <SelectField label="Alignment" value={data.align} onChange={(v) => set({ align: v })} options={[{ value: "left", label: "Left" }, { value: "center", label: "Centred" }]} />
      <CheckField label="Open in a new tab" checked={data.newTab} onChange={(v) => set({ newTab: v })} />
    </>
  );
}

function ContactForm({ data, set }: FormProps<"contact">) {
  return (
    <>
      <TextField label="Heading" value={data.heading} onChange={(v) => set({ heading: v })} maxLength={160} />
      <CheckField
        label="Use the library's contact details and opening hours"
        checked={data.useSite}
        onChange={(v) => set({ useSite: v })}
        hint="These are kept in Site settings, so changing them there updates every contact block."
      />
      {!data.useSite && (
        <>
          <TextField label="Email" value={data.email} onChange={(v) => set({ email: v })} maxLength={200} type="email" />
          <TextField label="Phone" value={data.phone} onChange={(v) => set({ phone: v })} maxLength={60} type="tel" />
          <AreaField label="Address (one line per row)" value={data.address.join("\n")} onChange={(v) => set({ address: v.split("\n").slice(0, 8) })} rows={4} maxLength={800} />
          <Repeater
            label="Opening hours"
            itemName="row"
            addLabel="Add a row"
            items={data.hours}
            max={10}
            onChange={(hours) => set({ hours })}
            makeNew={() => ({ days: "", time: "" })}
            render={(h, p) => (
              <>
                <TextField label="Days" value={h.days} onChange={(v) => p({ days: v })} maxLength={80} />
                <TextField label="Time" value={h.time} onChange={(v) => p({ time: v })} maxLength={80} />
              </>
            )}
          />
          <LinkField label="Map link (optional)" value={data.mapUrl} onChange={(v) => set({ mapUrl: v })} />
        </>
      )}
    </>
  );
}

function TableForm({ data, set }: FormProps<"table">) {
  const cols = data.columns;
  const setCell = (r: number, c: number, v: string) => set({ rows: data.rows.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row)) });
  const moveRow = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= data.rows.length) return;
    const next = [...data.rows];
    [next[i], next[j]] = [next[j], next[i]];
    set({ rows: next });
  };
  const resize = (columns: string[]) => set({ columns, rows: data.rows.map((r) => Array.from({ length: columns.length }, (_, i) => r[i] ?? "")) });
  return (
    <>
      <TextField label="Heading" value={data.heading} onChange={(v) => set({ heading: v })} maxLength={160} />
      <TextField label="Caption (optional)" value={data.caption} onChange={(v) => set({ caption: v })} maxLength={300} hint="Shown above the table and read by screen readers." />
      <CheckField label="The first column names each row" checked={data.rowHeaders} onChange={(v) => set({ rowHeaders: v })} hint="Tick this when the first cell of every row is a label, for example a category or a date." />
      <Repeater
        label="Columns"
        itemName="column"
        addLabel="Add a column"
        items={cols}
        max={12}
        onChange={resize}
        makeNew={() => "New column"}
        render={(c, _p, i) => <TextField label="Column heading" value={c} onChange={(v) => set({ columns: cols.map((x, k) => (k === i ? v : x)) })} maxLength={160} />}
      />
      <fieldset className="min-w-0 space-y-2">
        <legend className="font-ui text-sm font-semibold text-ink">Rows</legend>
        <ol className="space-y-2">
          {data.rows.map((row, r) => (
            <li key={r} className="rounded-[6px] border border-line bg-paper p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="font-ui text-xs font-semibold text-muted">Row {r + 1}</p>
                <div className="flex shrink-0">
                  <IconBtn label={`Move row ${r + 1} up`} disabled={r === 0} onClick={() => moveRow(r, -1)}>
                    <ArrowUp aria-hidden className="size-4" />
                  </IconBtn>
                  <IconBtn label={`Move row ${r + 1} down`} disabled={r === data.rows.length - 1} onClick={() => moveRow(r, 1)}>
                    <ArrowDown aria-hidden className="size-4" />
                  </IconBtn>
                  <IconBtn label={`Remove row ${r + 1}`} onClick={() => set({ rows: data.rows.filter((_, k) => k !== r) })}>
                    <Trash2 aria-hidden className="size-4" />
                  </IconBtn>
                </div>
              </div>
              <div className="space-y-2">
                {cols.map((c, ci) => (
                  <TextField key={ci} label={c || `Column ${ci + 1}`} value={row[ci] ?? ""} onChange={(v) => setCell(r, ci, v)} maxLength={1000} />
                ))}
              </div>
            </li>
          ))}
        </ol>
        {data.rows.length < 300 && (
          <Button type="button" variant="secondary" className="min-h-9 px-3 py-1.5 text-xs" onClick={() => set({ rows: [...data.rows, cols.map(() => "")] })}>
            Add a row
          </Button>
        )}
        <p className="text-sm text-muted">
          Cells accept <code>**bold**</code> and <code>[words](https://link)</code>.
        </p>
      </fieldset>
    </>
  );
}

/** The editing form for one section, chosen by type. */
export function SectionForm({
  type,
  data,
  onChange,
  media,
  onMedia,
}: {
  type: SectionType;
  data: unknown;
  onChange: (data: unknown) => void;
  media: Record<string, MediaInfo>;
  onMedia: (m: MediaInfo) => void;
}) {
  // each form narrows `data` and `set` to its own section type; the switch below guarantees the pairing
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const props: any = { data, set: (patch: object) => onChange({ ...(data as object), ...patch }), media, onMedia };
  const anchorId = String((data as { anchorId?: unknown } | null)?.anchorId ?? "");
  return (
    <>
      <TypeForm type={type} props={props} />
      <TextField
        label="Link name for this section (optional)"
        value={anchorId}
        onChange={(v) => props.set({ anchorId: v.toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 60) })}
        maxLength={60}
        spellCheck={false}
        hint={anchorId ? `Other links on this page can jump here with #${toAnchor(anchorId)}.` : "Letters, numbers and hyphens. Lets a link such as #fees jump to this section."}
      />
    </>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function TypeForm({ type, props }: { type: SectionType; props: any }) {
  switch (type) {
    case "text":
      return <TextForm {...props} />;
    case "image":
      return <ImageForm {...props} />;
    case "banner":
      return <BannerForm {...props} />;
    case "video":
      return <VideoForm {...props} />;
    case "gallery":
      return <GalleryForm {...props} />;
    case "cards":
      return <CardsForm {...props} />;
    case "links":
      return <LinksForm {...props} />;
    case "notices":
      return <NoticesForm {...props} />;
    case "file":
      return <FileForm {...props} />;
    case "button":
      return <ButtonForm {...props} />;
    case "contact":
      return <ContactForm {...props} />;
    case "table":
      return <TableForm {...props} />;
  }
}

/** One-line description of a section for the list. */
export function sectionSummary(type: SectionType, data: unknown): string {
  const d = (data ?? {}) as Record<string, unknown>;
  const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  switch (type) {
    case "text":
      return s(d.heading) || s(d.body).replace(/[#*\-[\]()]/g, "").slice(0, 60);
    case "banner":
      return s(d.title);
    case "image":
      return s(d.alt) || s(d.caption);
    case "video":
      return s(d.title) || s(d.youtubeUrl);
    case "gallery":
      return s(d.heading) || `${(d.images as unknown[] | undefined)?.length ?? 0} pictures`;
    case "cards":
      return s(d.heading) || `${(d.cards as unknown[] | undefined)?.length ?? 0} cards`;
    case "links":
      return s(d.heading) || `${(d.links as unknown[] | undefined)?.length ?? 0} links`;
    case "notices":
      return s(d.heading);
    case "file":
      return s(d.title);
    case "button":
      return s(d.label);
    case "contact":
      return s(d.heading);
    case "table":
      return s(d.heading) || s(d.caption) || `${(d.rows as unknown[] | undefined)?.length ?? 0} rows`;
  }
}
