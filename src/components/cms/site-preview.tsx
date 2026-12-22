"use client";

import { useState, type ElementType } from "react";
import clsx from "clsx";
import { Clock, ImagePlus, Mail, MapPin, Phone, Plus, X } from "lucide-react";
import type { SiteSettingsInput } from "@/lib/cms/site-actions";
import { mediaUrl, type MediaInfo } from "@/lib/cms/render-ctx";
import { MediaPicker } from "./media-picker";

/** Text edited in place. Commits on blur (Enter finishes, Escape restores). `lines` allows several lines. */
function Inline({ value, onChange, placeholder, className, as, lines = false }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string; as?: ElementType; lines?: boolean }) {
  const Tag = (as ?? "span") as ElementType;
  return (
    <Tag
      key={value}
      className={clsx(className, "edit-text", lines && "whitespace-pre-line")}
      data-empty={value === "" ? "" : undefined}
      data-ph={placeholder}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label={placeholder}
      aria-multiline={lines}
      onBlur={(e: React.FocusEvent<HTMLElement>) => {
        const raw = e.currentTarget.innerText.replace(/\n+$/, "");
        const next = lines ? raw : raw.replace(/\s*\n\s*/g, " ");
        if (next !== value) onChange(next);
      }}
      onKeyDown={(e: React.KeyboardEvent<HTMLElement>) => {
        if (e.key === "Escape") {
          e.currentTarget.innerText = value;
          e.currentTarget.blur();
        } else if (e.key === "Enter" && !lines) {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
    >
      {value}
    </Tag>
  );
}

/**
 * A live copy of the website's header and footer. Everything in it can be typed over directly; the sections below the preview
 * cover what cannot be shown here (links, catalogue address). Menu pages come from the website editor.
 */
export function SitePreview({
  v,
  set,
  media,
  onLogo,
  menuPages,
}: {
  v: SiteSettingsInput;
  set: (patch: Partial<SiteSettingsInput>) => void;
  media: Record<string, MediaInfo>;
  onLogo: (m: MediaInfo) => void;
  menuPages: string[];
}) {
  const [picker, setPicker] = useState(false);
  const logo = v.logoMediaId ? mediaUrl(v.logoMediaId) : "/img/wordmark-light.webp";
  void media;
  const setHour = (i: number, patch: Partial<{ days: string; time: string }>) => set({ hours: v.hours.map((h, j) => (j === i ? { ...h, ...patch } : h)) });
  const delHour = (i: number) => set({ hours: v.hours.filter((_, j) => j !== i) });
  const addHour = () => v.hours.length < 10 && set({ hours: [...v.hours, { days: "", time: "" }] });

  return (
    <section data-edit-canvas aria-label="Preview of the website header and footer" className="overflow-hidden rounded-[6px] border border-line-strong bg-paper shadow-sm [&_.edit-text]:cursor-text">
      <p className="font-ui border-b border-line bg-surface px-4 py-2 text-sm text-muted">
        <strong className="text-ink">This is how your website looks.</strong> Click any text in the header or footer and type to change it. Click the logo to choose another picture.
      </p>

      {/* orange strip */}
      <div className="font-ui bg-orange-deep text-[0.8rem] text-white">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2 sm:px-6">
          <span className="inline-flex items-center gap-1.5">
            <Mail aria-hidden className="size-3.5" />
            <Inline value={v.email} onChange={(email) => set({ email })} placeholder="Email address" />
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Phone aria-hidden className="size-3.5" />
            <Inline value={v.phone} onChange={(phone) => set({ phone })} placeholder="Phone number" />
          </span>
          {v.hours[0] && (
            <span className="inline-flex items-center gap-1.5">
              <Clock aria-hidden className="size-3.5" />
              <Inline value={v.hours[0].days} onChange={(days) => setHour(0, { days })} placeholder="Days" />:
              <Inline value={v.hours[0].time} onChange={(time) => setHour(0, { time })} placeholder="Time" />
            </span>
          )}
        </div>
      </div>

      {/* logo band */}
      <div className="band">
        <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-4">
            <button type="button" onClick={() => setPicker(true)} className="group relative shrink-0 rounded-[4px] outline-offset-4 focus-visible:outline-2" aria-label="Change the logo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logo} alt="" className="h-11 w-auto max-w-[12rem]" />
              <span className="font-ui absolute inset-0 flex items-center justify-center gap-1 rounded-[4px] bg-black/55 text-xs font-semibold text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
                <ImagePlus aria-hidden className="size-4" /> Change logo
              </span>
            </button>
            <span className="font-display min-w-0 border-l border-white/25 pl-4 leading-tight text-[#f6c36b]">
              <Inline as="span" value={v.name} onChange={(name) => set({ name })} placeholder="Library name" className="block text-lg tracking-[0.04em] uppercase" />
              <Inline as="span" value={v.institute} onChange={(institute) => set({ institute })} placeholder="Institute" className="block text-xs text-[var(--band-muted)]" />
            </span>
          </div>
          <span className="font-ui hidden min-h-11 shrink-0 items-center rounded-[4px] border border-white/40 px-4 text-sm font-semibold text-white sm:inline-flex">Login</span>
        </div>
      </div>

      {/* menu bar */}
      <div className="font-ui bg-[#ac3b67] text-white">
        <ul className="flex flex-wrap items-stretch px-2 sm:px-4">
          {["Home", ...menuPages, ...v.menuLinks.map((l) => l.label), "Departments"].map((l, i) => (
            <li key={l + i} className="flex h-11 items-center px-3 text-[0.75rem] font-semibold tracking-[0.08em] whitespace-nowrap uppercase">
              {l}
            </li>
          ))}
        </ul>
      </div>
      <p className="font-ui border-b border-line bg-surface px-4 py-1.5 text-xs text-muted">The menu bar shows your published pages. Change which pages appear and their order in the website editor. Extra menu links are further down.</p>

      <div className="px-4 py-10 text-center text-sm text-muted sm:px-6">The page content goes here.</div>

      {/* footer */}
      <footer className="band band-deep">
        <div className="grid gap-8 px-4 py-8 sm:px-6 md:grid-cols-3">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} alt="" className="h-9 w-auto max-w-[12rem]" />
            <p className="font-display mt-4 text-xl text-white">
              <Inline value={v.name} onChange={(name) => set({ name })} placeholder="Library name" />
            </p>
            <p className="mt-1 text-[var(--band-muted)] italic">
              <Inline value={v.tagline} onChange={(tagline) => set({ tagline })} placeholder="Tagline (optional)" />
            </p>
          </div>
          <div>
            <h3 className="font-ui mb-3 text-sm font-semibold text-[#ec97b8]">Contact</h3>
            <div className="space-y-2 text-sm text-[var(--band-muted)]">
              <p className="flex gap-2.5">
                <MapPin aria-hidden className="mt-0.5 size-4 shrink-0" />
                <Inline lines value={v.address.join("\n")} onChange={(x) => set({ address: x.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 8) })} placeholder="Address (press Enter for a new line)" className="block min-w-0 flex-1" />
              </p>
              <p className="flex gap-2.5">
                <Mail aria-hidden className="mt-0.5 size-4 shrink-0" />
                <Inline value={v.email} onChange={(email) => set({ email })} placeholder="Email address" className="break-all" />
              </p>
              <p className="flex gap-2.5">
                <Phone aria-hidden className="mt-0.5 size-4 shrink-0" />
                <Inline value={v.phone} onChange={(phone) => set({ phone })} placeholder="Phone number" />
              </p>
            </div>
          </div>
          <div>
            <h3 className="font-ui mb-3 text-sm font-semibold text-[#ec97b8]">Opening hours</h3>
            <div className="space-y-2 text-sm">
              {v.hours.map((h, i) => (
                <div key={i} className="group flex items-start justify-between gap-3 border-b border-white/10 pb-2">
                  <Inline value={h.days} onChange={(days) => setHour(i, { days })} placeholder="Days" className="text-[var(--band-muted)]" />
                  <span className="flex items-start gap-1.5">
                    <Inline value={h.time} onChange={(time) => setHour(i, { time })} placeholder="Time" className="font-medium whitespace-nowrap text-white tabular-nums" />
                    <button type="button" onClick={() => delHour(i)} aria-label={`Remove the row ${h.days || "opening hours"}`} className="rounded-[3px] p-0.5 text-[var(--band-muted)] hover:bg-white/15 hover:text-white">
                      <X aria-hidden className="size-3.5" />
                    </button>
                  </span>
                </div>
              ))}
              <button type="button" onClick={addHour} className="font-ui inline-flex min-h-8 items-center gap-1.5 rounded-[4px] border border-dashed border-white/40 px-2.5 text-xs font-semibold text-white hover:bg-white/10">
                <Plus aria-hidden className="size-3.5" /> Add a row
              </button>
            </div>
          </div>
        </div>
        <div className="border-t border-white/10 px-4 py-4 text-xs text-[var(--band-muted)] sm:px-6 sm:flex sm:items-center sm:justify-between">
          <p>
            &copy; {new Date().getFullYear()} {v.name}, {v.institute}.
          </p>
          <Inline value={v.footerText} onChange={(footerText) => set({ footerText })} placeholder="Footer line (optional)" />
        </div>
      </footer>

      <MediaPicker open={picker} onClose={() => setPicker(false)} type="image" onPick={(items) => items[0] && onLogo(items[0])} />
    </section>
  );
}
