"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { ArrowDown, ArrowUp, Bold, Heading2, Link2, List, ListOrdered, Plus, Trash2 } from "lucide-react";
import { Button, Field, Input, Textarea } from "@/components/ui";
import { isSafeHref, LINK_PROBLEM } from "@/lib/cms/links";
import type { MediaInfo } from "@/lib/cms/render-ctx";
import { MediaPicker, MediaThumb, type PickerType } from "./media-picker";

/** Small form pieces shared by every section form. */

export function TextField({ label, value, onChange, hint, maxLength = 300, ...rest }: { label: string; value: string; onChange: (v: string) => void; hint?: string; maxLength?: number } & Omit<React.ComponentProps<"input">, "value" | "onChange" | "maxLength" | "className">) {
  const id = useId();
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <Input id={id} value={value} maxLength={maxLength} onChange={(e) => onChange(e.target.value)} {...rest} />
    </Field>
  );
}

export function AreaField({ label, value, onChange, hint, rows = 3, maxLength = 600 }: { label: string; value: string; onChange: (v: string) => void; hint?: string; rows?: number; maxLength?: number }) {
  const id = useId();
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <Textarea id={id} value={value} rows={rows} maxLength={maxLength} onChange={(e) => onChange(e.target.value)} className="min-h-0" />
    </Field>
  );
}

export function LinkField({ label = "Link", value, onChange, hint }: { label?: string; value: string; onChange: (v: string) => void; hint?: string }) {
  const id = useId();
  const bad = value.trim() !== "" && !isSafeHref(value);
  return (
    <Field label={label} htmlFor={id} hint={hint ?? "A web address (https://...), a page on this site (/about), mailto: or tel:."} error={bad ? LINK_PROBLEM : undefined}>
      <Input id={id} value={value} maxLength={2000} onChange={(e) => onChange(e.target.value)} aria-invalid={bad} inputMode="url" autoComplete="off" spellCheck={false} />
    </Field>
  );
}

export function SelectField<T extends string>({ label, value, onChange, options, hint }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; hint?: string }) {
  const id = useId();
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)} className="w-full rounded-[4px] border border-line-strong bg-surface px-3 py-2 text-base text-text focus-visible:outline-2">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function CheckField({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="flex min-h-10 items-center gap-2.5 text-sm text-text">
        <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-[var(--rose)]" />
        {label}
      </label>
      {hint && <p className="ml-6 text-sm text-muted">{hint}</p>}
    </div>
  );
}

/** Picture, PDF or video chooser. Shows what is selected and opens the media library. */
export function MediaField({
  label,
  value,
  media,
  onChange,
  type = "image",
  optional = true,
}: {
  label: string;
  value: string | null;
  media: Record<string, MediaInfo>;
  onChange: (m: MediaInfo | null) => void;
  type?: PickerType;
  optional?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const m = value ? media[value] : null;
  return (
    <div className="space-y-1.5">
      <p className="font-ui text-sm font-semibold text-ink">{label}</p>
      <div className="flex items-center gap-3 rounded-[6px] border border-line bg-paper p-2">
        {m ? (
          <MediaThumb m={m} className="size-16 shrink-0 rounded-[4px]" />
        ) : (
          <span className="flex size-16 shrink-0 items-center justify-center rounded-[4px] border border-dashed border-line-strong text-xs text-muted">{value ? "Missing" : "None"}</span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-ink">{m ? m.name : value ? "This file was deleted. Choose another." : "Nothing chosen"}</p>
          <div className="mt-1 flex flex-wrap gap-2">
            <Button type="button" variant="secondary" className="min-h-9 px-3 py-1 text-xs" onClick={() => setOpen(true)}>
              {value ? "Change" : "Choose from library"}
            </Button>
            {value && optional && (
              <Button type="button" variant="ghost" className="min-h-9 px-3 py-1 text-xs" onClick={() => onChange(null)}>
                Remove
              </Button>
            )}
          </div>
        </div>
      </div>
      <MediaPicker open={open} onClose={() => setOpen(false)} type={type} onPick={(items) => items[0] && onChange(items[0])} />
    </div>
  );
}

/** A list of sub-items (cards, links, hours...) with add, remove, and move up or down. */
export function Repeater<T>({
  label,
  items,
  onChange,
  makeNew,
  render,
  addLabel,
  max = 30,
  itemName = "item",
  summary,
}: {
  label: string;
  items: T[];
  onChange: (items: T[]) => void;
  makeNew: () => T;
  render: (item: T, set: (patch: Partial<T>) => void, index: number) => ReactNode;
  addLabel: string;
  max?: number;
  itemName?: string;
  summary?: (item: T, i: number) => string;
}) {
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="font-ui text-sm font-semibold text-ink">{label}</legend>
      <ol className="space-y-2">
        {items.map((it, i) => (
          <li key={i} className="rounded-[6px] border border-line bg-paper p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="font-ui truncate text-xs font-semibold text-muted">
                {itemName[0].toUpperCase() + itemName.slice(1)} {i + 1}
                {summary && summary(it, i) ? `: ${summary(it, i)}` : ""}
              </p>
              <div className="flex shrink-0">
                <IconBtn label={`Move ${itemName} ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp aria-hidden className="size-4" />
                </IconBtn>
                <IconBtn label={`Move ${itemName} ${i + 1} down`} disabled={i === items.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown aria-hidden className="size-4" />
                </IconBtn>
                <IconBtn label={`Remove ${itemName} ${i + 1}`} onClick={() => onChange(items.filter((_, k) => k !== i))}>
                  <Trash2 aria-hidden className="size-4" />
                </IconBtn>
              </div>
            </div>
            <div className="space-y-3">{render(it, (patch) => onChange(items.map((x, k) => (k === i ? { ...x, ...patch } : x))), i)}</div>
          </li>
        ))}
      </ol>
      {items.length < max && (
        <Button type="button" variant="secondary" className="min-h-9 px-3 py-1.5 text-xs" onClick={() => onChange([...items, makeNew()])}>
          <Plus aria-hidden className="size-4" />
          {addLabel}
        </Button>
      )}
    </fieldset>
  );
}

export function IconBtn({ label, onClick, disabled, children, pressed }: { label: string; onClick?: () => void; disabled?: boolean; children: ReactNode; pressed?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={clsx("flex size-10 items-center justify-center rounded-[4px] text-ink hover:bg-paper-2 disabled:cursor-not-allowed disabled:opacity-35", pressed && "bg-paper-2")}
    >
      {children}
    </button>
  );
}

/** Text box with a small toolbar for the simple formatting the site supports (headings, bold, lists, links). */
export function RichTextField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);

  function edit(fn: (text: string, start: number, end: number) => { text: string; start: number; end: number }) {
    const el = ref.current;
    if (!el) return;
    const r = fn(value, el.selectionStart, el.selectionEnd);
    onChange(r.text);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(r.start, r.end);
    });
  }
  const lineRange = (t: string, s: number, e: number) => {
    const from = t.lastIndexOf("\n", s - 1) + 1;
    let to = t.indexOf("\n", e);
    if (to === -1) to = t.length;
    return [from, to] as const;
  };
  const prefixLines = (prefix: (i: number) => string) =>
    edit((t, s, e) => {
      const [from, to] = lineRange(t, s, e);
      const lines = t.slice(from, to).split("\n");
      const out = lines.map((l, i) => prefix(i) + l.replace(/^(#{2,3}\s+|[-*]\s+|\d{1,3}[.)]\s+)/, "")).join("\n");
      return { text: t.slice(0, from) + out + t.slice(to), start: from, end: from + out.length };
    });

  const tools: { label: string; icon: ReactNode; run: () => void }[] = [
    { label: "Heading", icon: <Heading2 aria-hidden className="size-4" />, run: () => prefixLines(() => "## ") },
    {
      label: "Bold",
      icon: <Bold aria-hidden className="size-4" />,
      run: () =>
        edit((t, s, e) => {
          const sel = t.slice(s, e) || "bold text";
          return { text: t.slice(0, s) + `**${sel}**` + t.slice(e), start: s + 2, end: s + 2 + sel.length };
        }),
    },
    { label: "Bulleted list", icon: <List aria-hidden className="size-4" />, run: () => prefixLines(() => "- ") },
    { label: "Numbered list", icon: <ListOrdered aria-hidden className="size-4" />, run: () => prefixLines((i) => `${i + 1}. `) },
    {
      label: "Link",
      icon: <Link2 aria-hidden className="size-4" />,
      run: () =>
        edit((t, s, e) => {
          const sel = t.slice(s, e) || "link text";
          const ins = `[${sel}](https://)`;
          const urlStart = s + sel.length + 3;
          return { text: t.slice(0, s) + ins + t.slice(e), start: urlStart, end: urlStart + 8 };
        }),
    },
  ];

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="font-ui block text-sm font-semibold text-ink">
        {label}
      </label>
      <div className="flex flex-wrap gap-0.5 rounded-t-[4px] border border-b-0 border-line-strong bg-paper-2 p-1" role="toolbar" aria-label="Formatting">
        {tools.map((t) => (
          <button key={t.label} type="button" aria-label={t.label} title={t.label} onClick={t.run} className="flex size-10 items-center justify-center rounded-[4px] text-ink hover:bg-surface">
            {t.icon}
          </button>
        ))}
      </div>
      <Textarea id={id} ref={ref} value={value} rows={9} maxLength={20000} onChange={(e) => onChange(e.target.value)} className="min-h-40 rounded-t-none font-sans" />
      <p className="text-sm text-muted">
        Leave a blank line between paragraphs. Start a line with <code>-</code> for a bullet or <code>1.</code> for a number. Use <code>**bold**</code> and <code>[words](https://link)</code>.
      </p>
    </div>
  );
}
