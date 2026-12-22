"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, Download, ExternalLink, EyeOff, Eye, GripVertical, Pencil, RefreshCw, Trash2, Upload } from "lucide-react";
import clsx from "clsx";
import { Alert, Button, Field, Input, Select, Tag, fmtBytes, fmtDate, buttonClass } from "@/components/ui";
import { DEFAULT_FILE_TYPE, FILE_TYPES, UNITS, fileTypeLabel } from "@/lib/packs/constants";
import { removeItemAction, reorderItemsAction, setItemVisibleAction, updateItemAction } from "@/lib/packs/actions";
import type { CoursePackSection } from "@/db/schema";
import type { ActionState, ItemView } from "@/lib/packs/types";

export type ManagerSection = { key: CoursePackSection; label: string; help: string; canUpload: boolean; items: ItemView[] };

type Notify = (state: ActionState) => void;

/** Upload with progress. A normal fetch has no progress events. */
function postUpload(body: FormData, onProgress: (pct: number) => void): Promise<{ ok?: boolean; error?: string }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/files/pack/upload");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onerror = () => resolve({ error: "The upload failed. Check your connection and try again." });
    xhr.onload = () => {
      try {
        resolve(JSON.parse(xhr.responseText));
      } catch {
        resolve({ error: xhr.status === 413 ? "The file is too large for the server." : "The upload failed. Please try again." });
      }
    };
    xhr.send(body);
  });
}

export function PackManager({
  packId,
  sections,
  canEdit,
  allowedTypes,
  maxMb,
  mode,
}: {
  packId: string;
  sections: ManagerSection[];
  canEdit: boolean;
  allowedTypes: string[];
  maxMb: number;
  mode: "librarian" | "staff";
}) {
  const router = useRouter();
  const [status, setStatus] = useState<ActionState>();
  const notify: Notify = (s) => {
    setStatus(s);
    if (s?.ok) router.refresh();
  };
  return (
    <div className="space-y-6">
      <div aria-live="polite" className="min-h-0 empty:hidden sticky top-2 z-10">
        {status?.error && <Alert tone="error">{status.error}</Alert>}
        {status?.ok && <Alert tone="ok">{status.ok}</Alert>}
      </div>
      {sections.map((s) => (
        <SectionBlock
          key={s.key + signature(s.items)}
          packId={packId}
          section={s}
          canEdit={canEdit}
          allowedTypes={allowedTypes}
          maxMb={maxMb}
          mode={mode}
          notify={notify}
        />
      ))}
    </div>
  );
}

const signature = (items: ItemView[]) =>
  items.map((i) => [i.id, i.order, i.title, i.visible, i.unit, i.fileType, i.uploadedAt, i.previous.length, i.showUsn].join("~")).join("|");

function SectionBlock({
  packId,
  section,
  canEdit,
  allowedTypes,
  maxMb,
  mode,
  notify,
}: {
  packId: string;
  section: ManagerSection;
  canEdit: boolean;
  allowedTypes: string[];
  maxMb: number;
  mode: "librarian" | "staff";
  notify: Notify;
}) {
  const [items, setItems] = useState(section.items);
  const [, startTransition] = useTransition();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const editable = canEdit && (mode === "librarian" || section.canUpload);

  function save(next: ItemView[]) {
    setItems(next);
    startTransition(async () => notify(await reorderItemsAction({ packId, section: section.key, orderedIds: next.map((i) => i.id) })));
  }
  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const from = items.findIndex((i) => i.id === e.active.id);
    const to = items.findIndex((i) => i.id === e.over!.id);
    if (from < 0 || to < 0) return;
    save(arrayMove(items, from, to));
  }
  function move(index: number, delta: -1 | 1) {
    const to = index + delta;
    if (to < 0 || to >= items.length) return;
    save(arrayMove(items, index, to));
  }

  return (
    <section aria-labelledby={`sec-${section.key}`} className="rounded-[6px] border border-line bg-surface">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
        <div>
          <h2 id={`sec-${section.key}`} className="font-display text-lg font-bold text-ink">
            {section.label} <span className="font-ui text-sm font-semibold text-muted">({items.length})</span>
          </h2>
          <p className="text-sm text-muted">{section.help}</p>
        </div>
      </header>
      {items.length === 0 ? (
        <p className="px-4 py-5 text-sm text-muted">{editable ? "Nothing here yet. Add the first file below." : "No files in this section."}</p>
      ) : (
        <DndContext id={`dnd-${section.key}`} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
            <ul className="divide-y divide-line">
              {items.map((item, index) => (
                <ItemRow
                  key={item.id}
                  item={item}
                  index={index}
                  last={items.length - 1}
                  editable={editable}
                  canMove={editable && items.length > 1}
                  mode={mode}
                  packId={packId}
                  notify={notify}
                  onMove={move}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}
      {editable && (
        <div className="border-t border-line bg-paper-2/60 px-4 py-3">
          <UploadForm packId={packId} section={section.key} label={section.label} allowedTypes={allowedTypes} maxMb={maxMb} notify={notify} />
        </div>
      )}
    </section>
  );
}

function ItemRow({
  item,
  index,
  last,
  editable,
  canMove,
  mode,
  packId,
  notify,
  onMove,
}: {
  item: ItemView;
  index: number;
  last: number;
  editable: boolean;
  canMove: boolean;
  mode: "librarian" | "staff";
  packId: string;
  notify: Notify;
  onMove: (index: number, delta: -1 | 1) => void;
}) {
  const sortable = useSortable({ id: item.id, disabled: !canMove });
  const style = { transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition };
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [uploading, setUploading] = useState<number | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const run = (fn: () => Promise<ActionState>) => startTransition(async () => notify(await fn()));

  async function replace(file: File) {
    setUploading(0);
    const body = new FormData();
    body.set("mode", "replace");
    body.set("packId", packId);
    body.set("itemId", item.id);
    body.set("file", file);
    const res = await postUpload(body, setUploading);
    setUploading(null);
    if (fileInput.current) fileInput.current.value = "";
    notify(res.ok ? { ok: `Replaced. The earlier version of "${item.title}" is kept.` } : { error: res.error ?? "The upload failed." });
  }

  const mini = "min-h-10 px-3 text-sm";
  const lockedForStaff = mode === "staff" && (item.source === "submission" || item.section === "sample_answers");
  const canChange = editable && !lockedForStaff;

  return (
    <li ref={sortable.setNodeRef} style={style} className={clsx("bg-surface px-4 py-3", sortable.isDragging && "relative z-20 shadow-lg ring-2 ring-rose")}>
      <div className="flex items-start gap-3">
        {canMove && canChange ? (
          <button
            type="button"
            ref={sortable.setActivatorNodeRef}
            {...sortable.attributes}
            {...sortable.listeners}
            aria-label={`Drag to reorder ${item.title}. With the keyboard press space, then the arrow keys.`}
            className="mt-0.5 flex size-10 shrink-0 cursor-grab touch-none items-center justify-center rounded-[4px] text-muted hover:bg-paper-2 active:cursor-grabbing"
          >
            <GripVertical size={20} aria-hidden />
          </button>
        ) : (
          <span className="size-2 shrink-0" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <a href={`/files/pack/${item.id}`} target="_blank" rel="noopener" className="font-ui break-words text-base font-semibold text-sky underline-offset-2 hover:underline">
              {item.title}
              <ExternalLink size={14} className="ml-1 inline align-[-2px]" aria-hidden />
            </a>
            {!item.visible && <Tag tone="warn">Hidden from readers</Tag>}
            {item.section === "sample_answers" && item.usn && <Tag tone={item.showUsn ? "info" : "neutral"}>{item.showUsn ? `USN shown: ${item.usn}` : "USN hidden"}</Tag>}
          </div>
          <p className="mt-1 text-sm text-muted">
            {[fileTypeLabel(item.fileType), item.unit, item.fileName, fmtBytes(item.sizeBytes)].filter(Boolean).join(" · ")}
          </p>
          <p className="text-sm text-muted">
            Uploaded by {item.uploadedBy} on {fmtDate(item.uploadedAt)}
            {item.previous.length > 0 && `, version ${item.previous.length + 1}`}
          </p>
        </div>
      </div>

      {canChange && !editing && (
        <div className="mt-2 flex flex-wrap gap-2 pl-0 sm:pl-[3.25rem]">
          {canMove && (
            <>
              <Button type="button" variant="secondary" className={mini} onClick={() => onMove(index, -1)} disabled={index === 0 || pending} aria-label={`Move ${item.title} up`}>
                <ArrowUp size={16} aria-hidden /> Up
              </Button>
              <Button type="button" variant="secondary" className={mini} onClick={() => onMove(index, 1)} disabled={index === last || pending} aria-label={`Move ${item.title} down`}>
                <ArrowDown size={16} aria-hidden /> Down
              </Button>
            </>
          )}
          <Button type="button" variant="secondary" className={mini} onClick={() => setEditing(true)} aria-label={`Rename or edit ${item.title}`}>
            <Pencil size={16} aria-hidden /> Edit
          </Button>
          <Button type="button" variant="secondary" className={mini} disabled={pending} onClick={() => run(() => setItemVisibleAction(item.id, !item.visible))} aria-label={`${item.visible ? "Hide" : "Show"} ${item.title}`}>
            {item.visible ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />} {item.visible ? "Hide" : "Show"}
          </Button>
          <input
            ref={fileInput}
            type="file"
            className="sr-only"
            tabIndex={-1}
            aria-label={`Choose the new file for ${item.title}`}
            onChange={(e) => e.target.files?.[0] && replace(e.target.files[0])}
          />
          <Button type="button" variant="secondary" className={mini} disabled={uploading !== null} onClick={() => fileInput.current?.click()} aria-label={`Replace the file of ${item.title}`}>
            <RefreshCw size={16} aria-hidden /> {uploading !== null ? `Uploading ${uploading}%` : "Replace file"}
          </Button>
          {confirmRemove ? (
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-ink">Remove this file?</span>
              <Button type="button" variant="danger" className={mini} disabled={pending} onClick={() => run(() => removeItemAction(item.id))}>
                Yes, remove
              </Button>
              <Button type="button" variant="ghost" className={mini} onClick={() => setConfirmRemove(false)}>
                Keep it
              </Button>
            </span>
          ) : (
            <Button type="button" variant="ghost" className={clsx(mini, "text-[#a4262c]")} onClick={() => setConfirmRemove(true)} aria-label={`Remove ${item.title}`}>
              <Trash2 size={16} aria-hidden /> Remove
            </Button>
          )}
        </div>
      )}

      {canChange && editing && <EditForm item={item} mode={mode} onClose={() => setEditing(false)} notify={notify} />}

      {item.previous.length > 0 && (
        <details className="mt-2 text-sm sm:pl-[3.25rem]">
          <summary className="cursor-pointer font-ui font-semibold text-ink">Earlier versions ({item.previous.length})</summary>
          <ul className="mt-1 space-y-1">
            {[...item.previous].reverse().map((p, i) => (
              <li key={p.mediaFileId} className="flex flex-wrap items-center gap-2 text-muted">
                <span>
                  Version {item.previous.length - i}: {p.name ?? "file"}, replaced {fmtDate(p.replacedAt)}
                  {p.replacedBy ? ` by ${p.replacedBy}` : ""}
                </span>
                <a href={`/files/pack/${item.id}?v=${p.mediaFileId}&download=1`} className="inline-flex min-h-8 items-center gap-1 text-sky underline">
                  <Download size={14} aria-hidden /> Download
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

function EditForm({ item, mode, onClose, notify }: { item: ItemView; mode: "librarian" | "staff"; onClose: () => void; notify: Notify }) {
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState(item.title);
  const [unit, setUnit] = useState(item.unit ?? "");
  const [fileType, setFileType] = useState(item.fileType ?? "");
  const [showUsn, setShowUsn] = useState(item.showUsn);
  const id = `edit-${item.id}`;
  return (
    <form
      className="mt-3 grid gap-3 rounded-[4px] border border-line bg-paper-2/60 p-3 sm:ml-[3.25rem] sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const res = await updateItemAction({ itemId: item.id, title, unit, fileType, showUsn: mode === "librarian" && item.section === "sample_answers" ? showUsn : undefined });
          notify(res);
          if (res?.ok) onClose();
        });
      }}
    >
      <div className="sm:col-span-2">
        <Field label="Name shown to readers" htmlFor={`${id}-title`}>
          <Input id={`${id}-title`} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required />
        </Field>
      </div>
      <Field label="File type" htmlFor={`${id}-type`}>
        <Select id={`${id}-type`} value={fileType} onChange={(e) => setFileType(e.target.value)}>
          <option value="">Not set</option>
          {FILE_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Unit" htmlFor={`${id}-unit`}>
        <Select id={`${id}-unit`} value={unit} onChange={(e) => setUnit(e.target.value)}>
          <option value="">Not set</option>
          {UNITS.map((u) => (
            <option key={u}>{u}</option>
          ))}
        </Select>
      </Field>
      {mode === "librarian" && item.section === "sample_answers" && (
        <label className="flex min-h-10 items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={showUsn} onChange={(e) => setShowUsn(e.target.checked)} className="size-5" />
          Show the student&apos;s USN to readers (hidden unless ticked)
        </label>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving" : "Save changes"}
        </Button>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function UploadForm({
  packId,
  section,
  label,
  allowedTypes,
  maxMb,
  notify,
}: {
  packId: string;
  section: CoursePackSection;
  label: string;
  allowedTypes: string[];
  maxMb: number;
  notify: Notify;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [fileType, setFileType] = useState(DEFAULT_FILE_TYPE[section]);
  const [unit, setUnit] = useState("");
  const [pct, setPct] = useState<number | null>(null);
  const [problem, setProblem] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const id = `up-${section}`;

  function pick(f: File | null) {
    setProblem(undefined);
    setFile(f);
    if (f && !title) setTitle(f.name.replace(/\.[^.]+$/, ""));
    if (f) {
      const ext = f.name.includes(".") ? f.name.split(".").pop()!.toLowerCase() : "";
      if (!allowedTypes.includes(ext)) setProblem(`This file type is not allowed. Allowed: ${allowedTypes.join(", ").toUpperCase()}.`);
      else if (f.size > maxMb * 1024 * 1024) setProblem(`The file is larger than ${maxMb} MB.`);
      else if (ext === "mp4" && fileType === DEFAULT_FILE_TYPE[section]) setFileType("video");
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file || problem) return;
    setPct(0);
    const body = new FormData();
    body.set("mode", "add");
    body.set("packId", packId);
    body.set("section", section);
    body.set("title", title);
    body.set("fileType", fileType);
    body.set("unit", unit);
    body.set("file", file);
    const res = await postUpload(body, setPct);
    setPct(null);
    if (res.ok) {
      setFile(null);
      setTitle("");
      setUnit("");
      if (input.current) input.current.value = "";
      notify({ ok: `Added to ${label}.` });
    } else {
      setProblem(res.error ?? "The upload failed.");
    }
  }

  return (
    <details className="group">
      <summary className={buttonClass("secondary", "cursor-pointer list-none")}>
        <Upload size={16} aria-hidden /> Add a file to {label}
      </summary>
      <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="File" htmlFor={`${id}-file`} hint={`Allowed: ${allowedTypes.join(", ").toUpperCase()}. Up to ${maxMb} MB.`} error={problem}>
            <input
              ref={input}
              id={`${id}-file`}
              type="file"
              accept={allowedTypes.map((t) => `.${t}`).join(",")}
              onChange={(e) => pick(e.target.files?.[0] ?? null)}
              className="block w-full min-h-11 rounded-[4px] border border-line-strong bg-surface p-2 text-sm file:mr-3 file:min-h-9 file:rounded-[4px] file:border-0 file:bg-paper-2 file:px-3 file:font-semibold"
              required
            />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Name shown to readers" htmlFor={`${id}-title`}>
            <Input id={`${id}-title`} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="For example: Module 1 notes" />
          </Field>
        </div>
        <Field label="File type" htmlFor={`${id}-type`}>
          <Select id={`${id}-type`} value={fileType} onChange={(e) => setFileType(e.target.value)}>
            {FILE_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Unit" htmlFor={`${id}-unit`}>
          <Select id={`${id}-unit`} value={unit} onChange={(e) => setUnit(e.target.value)}>
            <option value="">Not set</option>
            {UNITS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </Select>
        </Field>
        <div className="sm:col-span-2">
          <Button type="submit" disabled={!file || !!problem || pct !== null}>
            {pct !== null ? (pct < 100 ? `Uploading ${pct}%` : "Checking the file") : "Upload file"}
          </Button>
        </div>
      </form>
    </details>
  );
}
