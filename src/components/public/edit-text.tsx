"use client";

import { useEffect, useRef, useState, type ElementType, type ReactNode } from "react";
import clsx from "clsx";
import { ArrowDown, ArrowUp, ImagePlus, Plus, Trash2 } from "lucide-react";
import type { EditApi } from "@/lib/cms/render-ctx";
import { RichText } from "./rich-text";

/*
 * Click-to-edit building blocks. They are only rendered while the page editor has set `ctx.edit`; public pages render
 * plain elements instead. Edits are committed when the field loses focus (one edit equals one undo step, and React never
 * rewrites text while someone is typing, so the caret does not jump).
 */

export type Ed = { api: EditApi; id: string };

/** Text field edited in place. Enter finishes (Shift+Enter adds a line when `multiline`), Escape puts the old text back. */
export function EditText({
  ed,
  p,
  value,
  as,
  className,
  placeholder = "Click to type",
  multiline = false,
}: {
  ed: Ed;
  p: string;
  value: string;
  as?: ElementType;
  className?: string;
  placeholder?: string;
  multiline?: boolean;
}) {
  const Tag = (as ?? "span") as ElementType;
  const empty = value === "" ? "" : undefined;
  return (
    <Tag
      // remount when the stored value changes from outside (undo, redo), never while typing
      key={value}
      className={clsx(className, "edit-text")}
      data-empty={empty}
      data-ph={placeholder}
      contentEditable
      suppressContentEditableWarning
      spellCheck
      role="textbox"
      aria-label={placeholder}
      aria-multiline={multiline}
      onBlur={(e: React.FocusEvent<HTMLElement>) => {
        const next = e.currentTarget.innerText.replace(/\n+$/, "").replace(multiline ? /$^/ : /\s*\n\s*/g, " ");
        if (next !== value) ed.api.set(ed.id, p, next);
      }}
      onKeyDown={(e: React.KeyboardEvent<HTMLElement>) => {
        if (e.key === "Escape") {
          e.currentTarget.innerText = value;
          e.currentTarget.blur();
        } else if (e.key === "Enter" && !(multiline && e.shiftKey)) {
          e.preventDefault();
          e.currentTarget.blur();
        }
        e.stopPropagation();
      }}
      onKeyUp={(e: React.KeyboardEvent<HTMLElement>) => {
        if (e.key === " ") e.preventDefault(); // a space must not press a parent button or link
        e.stopPropagation();
      }}
      onPaste={(e: React.ClipboardEvent<HTMLElement>) => {
        e.preventDefault();
        const text = e.clipboardData.getData("text/plain");
        document.execCommand("insertText", false, multiline ? text : text.replace(/\s*\n\s*/g, " "));
      }}
    >
      {value}
    </Tag>
  );
}

/** Body text. Shows the real result; click to edit the simple markup in place, with buttons for bold, heading, bullets and links. */
export function EditRich({ ed, p, value, centered }: { ed: Ed; p: string; value: string; centered?: boolean }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  const ta = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    const el = ta.current;
    if (!el) return;
    el.focus();
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 4}px`;
  }, [open, draft]);

  const done = (save: boolean) => {
    setOpen(false);
    setLinkUrl(null);
    if (save && draft !== value) ed.api.set(ed.id, p, draft);
  };

  const edit = (fn: (text: string, a: number, b: number) => { text: string; a: number; b: number }) => {
    const el = ta.current;
    if (!el) return;
    const r = fn(draft, el.selectionStart, el.selectionEnd);
    setDraft(r.text);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(r.a, r.b);
    });
  };
  const lineStart = (t: string, i: number) => t.lastIndexOf("\n", i - 1) + 1;
  const bold = () => edit((t, a, b) => ({ text: t.slice(0, a) + "**" + (t.slice(a, b) || "bold text") + "**" + t.slice(b), a: a + 2, b: a + 2 + (b - a || 9) }));
  const prefixLines = (prefix: string) =>
    edit((t, a, b) => {
      const s = lineStart(t, a);
      const block = t.slice(s, b);
      const out = block.split("\n").map((l) => (l.startsWith(prefix) ? l.slice(prefix.length) : prefix + l)).join("\n");
      return { text: t.slice(0, s) + out + t.slice(b), a: s, b: s + out.length };
    });
  const addLink = (url: string) => {
    setLinkUrl(null);
    edit((t, a, b) => {
      const label = t.slice(a, b) || "link text";
      const md = `[${label}](${url})`;
      return { text: t.slice(0, a) + md + t.slice(b), a: a + md.length, b: a + md.length };
    });
  };

  if (!open) {
    return (
      <div
        role="button"
        tabIndex={0}
        aria-label="Edit this text"
        onClick={() => {
          setDraft(value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setDraft(value);
            setOpen(true);
          }
        }}
        className="edit-rich cursor-text"
      >
        {value.trim() ? <RichText source={value} centered={centered} /> : <p className="edit-placeholder">Click to write text</p>}
      </div>
    );
  }

  const btn = "font-ui inline-flex min-h-9 items-center rounded-[4px] border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-paper-2";
  return (
    <div data-edit-ui className="rounded-[6px] border-2 border-rose bg-surface p-2" onKeyDown={(e) => e.stopPropagation()} onKeyUp={(e) => e.stopPropagation()}>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <button type="button" className={btn} onMouseDown={(e) => e.preventDefault()} onClick={bold}>
          <strong>B</strong>
          <span className="sr-only">Bold</span>
        </button>
        <button type="button" className={btn} onMouseDown={(e) => e.preventDefault()} onClick={() => prefixLines("## ")}>
          Heading
        </button>
        <button type="button" className={btn} onMouseDown={(e) => e.preventDefault()} onClick={() => prefixLines("- ")}>
          Bullets
        </button>
        <button type="button" className={btn} onMouseDown={(e) => e.preventDefault()} onClick={() => setLinkUrl("https://")}>
          Link
        </button>
        <span className="ml-auto flex gap-1.5">
          <button type="button" className={btn} onClick={() => done(false)}>
            Cancel
          </button>
          <button type="button" className={clsx(btn, "border-rose bg-rose text-on-rose hover:bg-rose-2")} onClick={() => done(true)}>
            Done
          </button>
        </span>
      </div>
      {linkUrl !== null && (
        <form
          className="mb-2 flex gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (linkUrl.trim()) addLink(linkUrl.trim());
          }}
        >
          <label className="sr-only" htmlFor="rich-link-url">
            Link address
          </label>
          <input id="rich-link-url" autoFocus value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://... or /page-name" className="min-h-9 flex-1 rounded-[4px] border border-line-strong bg-white px-2 text-sm text-[#25263d]" />
          <button type="submit" className={btn}>
            Add link
          </button>
        </form>
      )}
      <textarea
        ref={ta}
        value={draft}
        maxLength={20000}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") done(false);
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") done(true);
        }}
        aria-label="Text of this section"
        className="block min-h-32 w-full resize-none rounded-[4px] border border-line bg-white p-2 font-mono text-sm leading-relaxed text-[#25263d]"
      />
      <p className="mt-1.5 text-xs text-muted">A blank line starts a new paragraph. Select words, then use the buttons. Ctrl+Enter finishes.</p>
    </div>
  );
}

/** A picture or file spot: click to choose from the media library. Shows its children (the current picture) or an empty prompt. */
export function MediaSlot({
  ed,
  p,
  type,
  label,
  className,
  children,
}: {
  ed: Ed;
  p: string;
  type: "image" | "file" | "video";
  label: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      data-edit-ui
      role="button"
      tabIndex={0}
      aria-label={label}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        ed.api.pickMedia(ed.id, p, type);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          ed.api.pickMedia(ed.id, p, type);
        }
      }}
      className={clsx("edit-slot group/slot relative block cursor-pointer", className)}
    >
      {children ?? (
        <span className="flex min-h-28 w-full items-center justify-center gap-2 rounded-[6px] border-2 border-dashed border-line-strong bg-paper-2 p-4 text-sm font-semibold text-muted">
          <ImagePlus aria-hidden className="size-5" />
          {label}
        </span>
      )}
      {children && (
        <span className="font-ui pointer-events-none absolute right-2 bottom-2 inline-flex items-center gap-1.5 rounded-[4px] bg-[#201e3e]/90 px-2.5 py-1.5 text-xs font-semibold text-white opacity-0 group-hover/slot:opacity-100 group-focus-visible/slot:opacity-100">
          <ImagePlus aria-hidden className="size-4" />
          {label}
        </span>
      )}
    </div>
  );
}

/** Wraps one item of a list (a card, a link, a picture). Shows move and remove buttons on hover or focus. */
export function ItemWrap({ ed, p, index, count, className, children }: { ed: Ed; p: string; index: number; count: number; className?: string; children: ReactNode }) {
  const tool = "flex size-8 items-center justify-center rounded-[4px] bg-[#201e3e] text-white hover:bg-[#ac3b67] disabled:opacity-30 disabled:hover:bg-[#201e3e]";
  return (
    <div className={clsx("edit-item group/item relative", className)}>
      {children}
      <div data-edit-ui className="absolute -top-3 right-2 z-20 hidden gap-1 group-hover/item:flex group-focus-within/item:flex">
        <button type="button" className={tool} aria-label="Move this item earlier" disabled={index === 0} onClick={() => ed.api.moveItem(ed.id, p, index, -1)}>
          <ArrowUp aria-hidden className="size-4" />
        </button>
        <button type="button" className={tool} aria-label="Move this item later" disabled={index === count - 1} onClick={() => ed.api.moveItem(ed.id, p, index, 1)}>
          <ArrowDown aria-hidden className="size-4" />
        </button>
        <button type="button" className={tool} aria-label="Remove this item" onClick={() => ed.api.removeItem(ed.id, p, index)}>
          <Trash2 aria-hidden className="size-4" />
        </button>
      </div>
    </div>
  );
}

export function AddItem({ ed, p, blank, label }: { ed: Ed; p: string; blank: unknown; label: string }) {
  return (
    <button
      data-edit-ui
      type="button"
      onClick={() => ed.api.addItem(ed.id, p, blank)}
      className="font-ui mt-3 inline-flex min-h-10 items-center gap-2 rounded-[4px] border-2 border-dashed border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:border-rose hover:text-rose"
    >
      <Plus aria-hidden className="size-4" />
      {label}
    </button>
  );
}

/** A small note shown only in the editor, for parts that are set elsewhere (for example the contact details of the site). */
export function EditNote({ children }: { children: ReactNode }) {
  return (
    <p data-edit-ui className="font-ui mt-2 rounded-[4px] border border-dashed border-line-strong bg-paper-2 px-3 py-2 text-xs text-muted">
      {children}
    </p>
  );
}

/** A small button laid over a section (for example "Change background picture"). */
export function EditChip({ ed, p, type, label, className }: { ed: Ed; p: string; type: "image" | "file" | "video"; label: string; className?: string }) {
  return (
    <button
      data-edit-ui
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        ed.api.pickMedia(ed.id, p, type);
      }}
      className={clsx("font-ui z-20 inline-flex min-h-9 items-center gap-1.5 rounded-[4px] bg-[#201e3e]/90 px-3 text-xs font-semibold text-white hover:bg-[#ac3b67]", className)}
    >
      <ImagePlus aria-hidden className="size-4" />
      {label}
    </button>
  );
}
