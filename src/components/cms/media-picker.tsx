"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import clsx from "clsx";
import { FileText, Film, X } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { mediaUrl, type MediaInfo, type MediaListItem } from "@/lib/cms/render-ctx";
import { MediaUploader } from "./media-uploader";

export type PickerType = "image" | "pdf" | "video" | "file" | "all";

export function MediaThumb({ m, className }: { m: Pick<MediaInfo, "id" | "mime" | "name">; className?: string }) {
  if (m.mime.startsWith("image/"))
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={mediaUrl(m.id)} alt="" className={clsx("object-cover", className)} />;
  return (
    <span className={clsx("flex items-center justify-center bg-paper-2 text-muted", className)}>
      {m.mime.startsWith("video/") ? <Film aria-hidden className="size-6" /> : <FileText aria-hidden className="size-6" />}
    </span>
  );
}

/**
 * Pick one or several files from the media library, or upload a new one. A native <dialog> gives a focus trap and Escape to close.
 */
export function MediaPicker({
  open,
  onClose,
  onPick,
  type = "all",
  multiple = false,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (items: MediaInfo[]) => void;
  type?: PickerType;
  multiple?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<MediaListItem[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [tab, setTab] = useState<"library" | "upload">("library");
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
    } else if (!open && d.open) d.close();
  }, [open]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/dashboard/media/list?type=${type}&q=${encodeURIComponent(q)}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const body = (await res.json()) as { items: MediaListItem[] };
      setItems(body.items);
    } catch {
      setError("The media library could not be loaded. Try again.");
    } finally {
      setLoading(false);
    }
  }, [type, q]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [open, load, q]);

  const toggle = (id: string) => setSelected((s) => (multiple ? (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]) : [id]));
  const confirm = () => {
    const chosen = items.filter((i) => selected.includes(i.id));
    if (chosen.length) onPick(chosen);
    setSelected([]);
    onClose();
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={() => {
        setSelected([]);
        onClose();
      }}
      className="m-auto max-h-[92dvh] w-[min(56rem,calc(100vw-1.5rem))] rounded-[6px] border border-line-strong bg-surface p-0 text-text backdrop:bg-black/50"
    >
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 id={titleId} className="font-display text-xl font-bold text-ink">
          Media library
        </h2>
        <button type="button" onClick={() => ref.current?.close()} className="flex size-10 items-center justify-center rounded-[4px] hover:bg-paper-2" aria-label="Close">
          <X aria-hidden className="size-5" />
        </button>
      </div>
      <div className="flex gap-1 border-b border-line px-4 pt-2" role="tablist" aria-label="Media">
        {(["library", "upload"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={clsx("font-ui min-h-10 border-b-2 px-3 text-sm font-semibold", tab === t ? "border-rose text-ink" : "border-transparent text-muted hover:text-ink")}
          >
            {t === "library" ? "Choose a file" : "Upload a new file"}
          </button>
        ))}
      </div>
      <div className="max-h-[62dvh] overflow-y-auto p-4">
        {tab === "upload" ? (
          <MediaUploader
            accept={type === "image" ? "image/jpeg,image/png,image/webp,image/gif" : type === "pdf" ? "application/pdf" : type === "video" ? "video/mp4" : undefined}
            onUploaded={(m) => {
              setItems((cur) => [{ ...m, createdAt: new Date().toISOString(), own: true }, ...cur]);
              setSelected(multiple ? (s) => [...s, m.id] : [m.id]);
              setTab("library");
            }}
          />
        ) : (
          <>
            <div className="mb-3 max-w-sm">
              <label htmlFor={`${titleId}-q`} className="sr-only">
                Search files
              </label>
              <Input id={`${titleId}-q`} type="search" placeholder="Search by name or description" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            {error && <p role="alert" className="mb-3 text-sm font-medium text-[#a4262c]">{error}</p>}
            {loading && items.length === 0 && <p className="text-muted">Loading...</p>}
            {!loading && items.length === 0 && !error && <p className="text-muted">No files yet. Use the Upload tab to add one.</p>}
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {items.map((m) => {
                const on = selected.includes(m.id);
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(m.id)}
                      onDoubleClick={() => {
                        if (!multiple) {
                          onPick([m]);
                          onClose();
                        }
                      }}
                      className={clsx("block w-full rounded-[6px] border-2 bg-surface p-1.5 text-left hover:border-rose", on ? "border-rose bg-rose-soft" : "border-line")}
                    >
                      <MediaThumb m={m} className="aspect-[4/3] w-full rounded-[4px]" />
                      <span className="mt-1 block truncate text-xs font-semibold text-ink">{m.name}</span>
                      <span className="block truncate text-xs text-muted">{m.alt || m.mime.split("/")[1]}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-4 py-3">
        <span className="mr-auto text-sm text-muted" aria-live="polite">
          {selected.length ? `${selected.length} selected` : "Select a file"}
        </span>
        <Button type="button" variant="secondary" onClick={() => ref.current?.close()}>
          Cancel
        </Button>
        <Button type="button" onClick={confirm} disabled={!selected.length}>
          Use {multiple ? "selected files" : "this file"}
        </Button>
      </div>
    </dialog>
  );
}
