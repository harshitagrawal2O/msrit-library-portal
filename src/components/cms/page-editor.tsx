"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import clsx from "clsx";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowLeft, ArrowUp, Check, Copy, Eye, EyeOff, GripVertical, History, Monitor, Plus, Redo2, Settings2, Smartphone, Trash2, Undo2 } from "lucide-react";
import { Alert, Button, Field, Input, Tag, fmtDateTime } from "@/components/ui";
import { PageBody } from "@/components/public/sections";
import { withdrawRequestAction, publishPageAction, rollbackAction, saveDraftAction, unpublishPageAction, updatePageSettingsAction } from "@/lib/cms/actions";
import type { EditApi, MediaInfo, RenderCtx } from "@/lib/cms/render-ctx";
import type { Ed } from "@/components/public/edit-text";
import { defaultData, newSectionId, SECTION_META, SECTION_TYPES, type Section, type SectionType } from "@/lib/cms/sections";
import { CheckField, IconBtn, SelectField } from "./fields";
import { MediaPicker, type PickerType } from "./media-picker";
import { SectionForm, sectionSummary } from "./section-forms";

export type EditorVersion = { id: string; publishedAt: string; by: string; note: string | null; current: boolean };
export type EditorProps = {
  page: {
    id: string;
    title: string;
    slug: string;
    status: "draft" | "published";
    visibility: "public" | "hidden";
    showInMenu: boolean;
    pendingApproval: boolean;
    departmentName: string | null;
    departmentCode: string | null;
    isSiteHome: boolean;
  };
  initialSections: Section[];
  initialHash: string;
  versions: EditorVersion[];
  ctx: RenderCtx;
  role: "librarian" | "hod";
  approvalOn: boolean;
  locked: boolean;
  hasUnpublished: boolean;
  lastDecision: { kind: "rejected" | "approved"; reason: string | null; at: string } | null;
};

/** Immutable deep set. Path segments that address arrays are numbers, for example "cards.2.title". */
function setIn(obj: unknown, path: string[], value: unknown): unknown {
  if (!path.length) return value;
  const [k, ...rest] = path;
  const isArr = Array.isArray(obj);
  const base: Record<string, unknown> | unknown[] = isArr ? [...(obj as unknown[])] : { ...((obj as Record<string, unknown>) ?? {}) };
  const key = isArr ? Number(k) : k;
  (base as Record<string | number, unknown>)[key] = setIn((obj as Record<string | number, unknown> | undefined)?.[key], rest, value);
  return base;
}
const getIn = (obj: unknown, path: string[]) => path.reduce<unknown>((a, k) => (a == null ? a : (a as Record<string, unknown>)[k]), obj);
const MAX_UNDO = 60;
type PickTarget = { sectionId: string; path: string; type: "image" | "file" | "video" };

type SaveState = { kind: "saved"; at: Date } | { kind: "dirty" } | { kind: "saving" } | { kind: "error"; message: string; conflict?: boolean };

export function PageEditor(props: EditorProps) {
  const { page, role, approvalOn, locked } = props;
  const router = useRouter();
  const [title, setTitle] = useState(page.title);
  const [sections, setSections] = useState<Section[]>(props.initialSections);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState<"tools" | "canvas">("canvas");
  const [toolsOpen, setToolsOpen] = useState(false); // wide screens: the tools panel is a drawer, so the page gets the room
  const [tab, setTab] = useState<"sections" | "settings" | "history">("sections");
  const [mode, setMode] = useState<"desktop" | "phone">("desktop");
  const [media, setMedia] = useState<Record<string, MediaInfo>>(props.ctx.media);
  const [adding, setAdding] = useState(false);
  const [save, setSave] = useState<SaveState>({ kind: "saved", at: new Date() });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [edited, setEdited] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error" | "info"; text: string } | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const panelRef = useRef<HTMLDivElement>(null);
  const focusPanel = useRef(false);

  // ── autosave ──
  const latest = useRef({ title, sections });
  const baseHash = useRef(props.initialHash);
  const editVersion = useRef(0);
  const savedVersion = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chain = useRef<Promise<boolean>>(Promise.resolve(true));
  const stopped = useRef(false);

  useEffect(() => {
    latest.current = { title, sections };
  }, [title, sections]);

  const doSave = useCallback(async (): Promise<boolean> => {
    if (stopped.current) return false;
    if (editVersion.current === savedVersion.current) return true;
    const ver = editVersion.current;
    const snap = latest.current;
    setSave({ kind: "saving" });
    try {
      const res = await saveDraftAction({ pageId: page.id, baseHash: baseHash.current, title: snap.title, sections: snap.sections.map((s) => ({ id: s.id, type: s.type, hidden: s.hidden, data: s.data })) });
      if (res.ok) {
        baseHash.current = res.hash;
        savedVersion.current = ver;
        setErrors({});
        setSave(ver === editVersion.current ? { kind: "saved", at: new Date(res.savedAt) } : { kind: "dirty" });
        return true;
      }
      if (res.conflict) stopped.current = true;
      setErrors(res.sectionErrors ?? {});
      setSave({ kind: "error", message: res.error, conflict: res.conflict });
      return false;
    } catch {
      setSave({ kind: "error", message: "The draft could not be saved. Check your connection. Your changes are still on this screen." });
      return false;
    }
  }, [page.id]);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    chain.current = chain.current.then(doSave);
    return chain.current;
  }, [doSave]);

  const touched = useCallback(() => {
    editVersion.current += 1;
    setEdited(true);
    setSave((s) => (s.kind === "saving" ? s : { kind: "dirty" }));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 1200);
  }, [flush]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (editVersion.current !== savedVersion.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    // a new version appeared (publish or rollback): the "unpublished changes" flag starts again
    const t = setTimeout(() => setEdited(false), 0);
    return () => clearTimeout(t);
  }, [props.versions[0]?.id]);

  // ── edits (every change goes through mutate: one undo step each) ──
  const sectionsRef = useRef<Section[]>(props.initialSections);
  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  const undoStack = useRef<Section[][]>([]);
  const redoStack = useRef<Section[][]>([]);
  const [histSize, setHistSize] = useState({ u: 0, r: 0 });
  const syncHist = () => setHistSize({ u: undoStack.current.length, r: redoStack.current.length });
  const apply = useCallback(
    (next: Section[]) => {
      sectionsRef.current = next;
      setSections(next);
      touched();
    },
    [touched],
  );
  const mutate = useCallback(
    (fn: (cur: Section[]) => Section[]) => {
      if (lockedRef.current) return;
      const cur = sectionsRef.current;
      const next = fn(cur);
      if (next === cur) return;
      undoStack.current.push(cur);
      if (undoStack.current.length > MAX_UNDO) undoStack.current.shift();
      redoStack.current = [];
      apply(next);
      setHistSize({ u: undoStack.current.length, r: 0 });
    },
    [apply],
  );
  const undo = useCallback(
    (dir: -1 | 1) => {
      if (lockedRef.current) return;
      const from = dir === -1 ? undoStack.current : redoStack.current;
      const to = dir === -1 ? redoStack.current : undoStack.current;
      const prev = from.pop();
      if (!prev) return;
      to.push(sectionsRef.current);
      apply(prev);
      syncHist();
    },
    [apply],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.isContentEditable || el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT")) return; // the browser owns undo while typing
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        undo(-1);
      } else if (k === "y" || (k === "z" && e.shiftKey)) {
        e.preventDefault();
        undo(1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo]);

  // ── click-to-edit API for the page canvas (stable on purpose: it only reads refs, so text fields are never remounted under the caret) ──
  const [pick, setPick] = useState<PickTarget | null>(null);
  const editApi = useMemo<EditApi>(() => {
    const upd = (id: string, fn: (data: unknown) => unknown) =>
      mutate((cur) => {
        const i = cur.findIndex((x) => x.id === id);
        if (i < 0) return cur;
        const data = fn(cur[i].data);
        return data === cur[i].data ? cur : cur.map((x, j) => (j === i ? { ...x, data } : x));
      });
    return {
      set: (id, path, value) => upd(id, (d) => (getIn(d, path.split(".")) === value ? d : setIn(d, path.split("."), value))),
      pickMedia: (sectionId, path, type) => setPick({ sectionId, path, type }),
      addItem: (id, path, blank) => upd(id, (d) => setIn(d, path.split("."), [...(((getIn(d, path.split(".")) as unknown[]) ?? [])), structuredClone(blank)])),
      removeItem: (id, path, index) =>
        upd(id, (d) =>
          setIn(
            d,
            path.split("."),
            ((getIn(d, path.split(".")) as unknown[]) ?? []).filter((_, i) => i !== index),
          ),
        ),
      moveItem: (id, path, index, delta) =>
        upd(id, (d) => {
          const arr = [...(((getIn(d, path.split(".")) as unknown[]) ?? []))];
          const j = index + delta;
          if (j < 0 || j >= arr.length) return d;
          [arr[index], arr[j]] = [arr[j], arr[index]];
          return setIn(d, path.split("."), arr);
        }),
    };
  }, [mutate]);
  const titleEd = useMemo<Ed>(
    () => ({
      id: "title",
      api: { ...editApi, set: (_id, _p, v) => (setTitle(String(v).slice(0, 120)), touched()) },
    }),
    [editApi, touched],
  );
  const applyPick = (items: MediaInfo[]) => {
    const t = pick;
    if (!t || !items.length) return;
    for (const m of items) onMediaRef.current(m);
    const parts = t.path.split(".");
    mutate((cur) =>
      cur.map((x) => {
        if (x.id !== t.sectionId) return x;
        const target = getIn(x.data, parts);
        // an array path ("images") appends the chosen pictures
        if (Array.isArray(target)) return { ...x, data: setIn(x.data, parts, [...target, ...items.map((m) => ({ mediaId: m.id, alt: m.alt || m.name.replace(/\.[^.]+$/, ""), caption: "" }))]) };
        const m = items[0];
        let data = setIn(x.data, parts, m.id);
        if (t.type === "image" && parts[parts.length - 1] === "mediaId") {
          const altPath = [...parts.slice(0, -1), "alt"];
          const cur = getIn(data, altPath);
          if (typeof cur === "string" && cur === "") data = setIn(data, altPath, m.alt || m.name.replace(/\.[^.]+$/, ""));
        }
        return { ...x, data };
      }),
    );
    setPick(null);
  };

  const onMedia = useCallback((m: MediaInfo) => setMedia((cur) => (cur[m.id] ? cur : { ...cur, [m.id]: m })), []);
  const onMediaRef = useRef(onMedia);
  onMediaRef.current = onMedia;
  /** From the list, the toolbar or after adding: opens the section in the tools panel. From a click on the page: only outlines it. */
  const select = (id: string | null, focus = false) => {
    setSelectedId(id);
    focusPanel.current = focus;
    setTab("sections");
    if (focus) {
      setView("tools");
      setToolsOpen(true);
    }
  };
  const selectOnCanvas = useCallback((id: string | null) => setSelectedId((cur) => (cur === id ? cur : id)), []);
  useEffect(() => {
    if (!focusPanel.current || !selectedId) return;
    focusPanel.current = false;
    const el = panelRef.current?.querySelector<HTMLElement>("input:not([type=checkbox]), textarea, select");
    el?.focus({ preventScroll: false });
    panelRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedId, view]);

  const add = (type: SectionType) => {
    const s: Section = { id: newSectionId(), type, hidden: false, data: defaultData(type) };
    mutate((cur) => {
      const i = cur.findIndex((x) => x.id === selectedId);
      return i >= 0 ? [...cur.slice(0, i + 1), s, ...cur.slice(i + 1)] : [...cur, s];
    });
    setAdding(false);
    select(s.id);
    setView("canvas");
    setToolsOpen(false);
    requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector(`[data-section-id="${s.id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" })));
  };
  const move = (id: string, d: -1 | 1) =>
    mutate((cur) => {
      const i = cur.findIndex((s) => s.id === id);
      const j = i + d;
      return i < 0 || j < 0 || j >= cur.length ? cur : arrayMove(cur, i, j);
    });
  const duplicate = (id: string) => {
    const nid = newSectionId();
    mutate((cur) => {
      const i = cur.findIndex((s) => s.id === id);
      if (i < 0) return cur;
      const copy: Section = { ...cur[i], id: nid, data: structuredClone(cur[i].data) };
      return [...cur.slice(0, i + 1), copy, ...cur.slice(i + 1)];
    });
    select(nid);
  };
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const remove = (id: string) => {
    mutate((cur) => cur.filter((s) => s.id !== id));
    setConfirmDelete(null);
    if (selectedId === id) setSelectedId(null);
  };

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    mutate((cur) => {
      const from = cur.findIndex((s) => s.id === active.id);
      const to = cur.findIndex((s) => s.id === over.id);
      return from < 0 || to < 0 ? cur : arrayMove(cur, from, to);
    });
  };

  // ── publish ──
  const [note, setNote] = useState("");
  const publish = () =>
    startTransition(async () => {
      setMessage(null);
      const ok = await flush();
      if (!ok) {
        setMessage({ tone: "error", text: "Fix the problem shown above first, then publish." });
        setPublishOpen(false);
        return;
      }
      const res = await publishPageAction({ pageId: page.id, note });
      setPublishOpen(false);
      if (!res.ok) return setMessage({ tone: "error", text: res.error });
      setNote("");
      setMessage({ tone: "ok", text: res.requested ? "Sent to the librarian for approval. You can keep reading this page, but it cannot be edited until it is decided." : "Published. Visitors now see this version." });
      router.refresh();
    });

  const crumbs = page.departmentName ? [{ label: "Departments" }, { label: page.departmentName }] : undefined;
  const ctx = useMemo<RenderCtx>(() => ({ ...props.ctx, media, edit: locked ? undefined : editApi }), [props.ctx, media, locked, editApi]);
  const unpublished = props.hasUnpublished || edited;
  const previewHref = `/preview/${page.id}`;

  const saveText =
    save.kind === "saving" ? "Saving..." : save.kind === "dirty" ? "Unsaved changes" : save.kind === "error" ? "Not saved" : `Saved at ${new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" }).format(save.at)}`;

  return (
    <div className="space-y-4">
      {props.lastDecision && !locked && props.lastDecision.kind === "rejected" && (
        <Alert tone="warn">
          The librarian sent your last publish request back{props.lastDecision.reason ? `: ${props.lastDecision.reason}` : "."} Make the changes and publish again.
        </Alert>
      )}
      {locked && (
        <Alert tone="info">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>This page is waiting for the librarian to approve it, so it cannot be edited now.</span>
            <form action={withdrawRequestAction}>
              <input type="hidden" name="pageId" value={page.id} />
              <Button type="submit" variant="secondary" className="min-h-9">
                Withdraw the request to edit again
              </Button>
            </form>
          </div>
        </Alert>
      )}
      {save.kind === "error" && (
        <Alert tone="error">
          {save.message}
          {save.conflict && (
            <>
              {" "}
              <button type="button" className="font-semibold underline" onClick={() => window.location.reload()}>
                Reload the page
              </button>
            </>
          )}
        </Alert>
      )}
      {message && <Alert tone={message.tone}>{message.text}</Alert>}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <Link href="/dashboard/pages" className="font-ui mb-1 inline-flex min-h-8 items-center gap-1.5 text-sm font-semibold text-rose hover:underline">
            <ArrowLeft aria-hidden className="size-4" />
            All pages
          </Link>
          <label htmlFor="page-title" className="sr-only">
            Page title
          </label>
          <input
            id="page-title"
            value={title}
            maxLength={120}
            disabled={locked}
            onChange={(e) => {
              setTitle(e.target.value);
              touched();
            }}
            className="font-display w-full rounded-[4px] border border-transparent bg-transparent px-1 py-0.5 text-2xl font-bold text-ink hover:border-line-strong focus-visible:border-line-strong md:text-3xl"
          />
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-sm text-muted">
            <span>{page.departmentName ? `${page.departmentName} · /departments/${page.departmentCode?.toLowerCase()}/${page.slug}` : page.isSiteHome ? "Home page · /" : `/${page.slug}`}</span>
            {page.status === "published" ? <Tag tone={unpublished ? "warn" : "ok"}>{unpublished ? "Live, with unpublished changes" : "Live"}</Tag> : <Tag>Not published</Tag>}
            {page.pendingApproval && <Tag tone="info">Waiting for approval</Tag>}
            {page.visibility === "hidden" && <Tag tone="bad">Hidden</Tag>}
            <span role="status" aria-live="polite" className={clsx(save.kind === "error" && "font-semibold text-[#a4262c]")}>
              {saveText}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={previewHref}
            target="_blank"
            rel="noopener"
            onClick={(e) => {
              if (editVersion.current !== savedVersion.current) {
                e.preventDefault();
                void flush().then((ok) => ok && window.open(previewHref, "_blank", "noopener"));
              }
            }}
            className="font-ui inline-flex min-h-10 items-center justify-center gap-2 rounded-[4px] border border-line-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-paper-2"
          >
            Preview in a new tab
          </a>
          <Button variant="secondary" disabled={locked || save.kind === "saving" || (save.kind === "saved" && editVersion.current === savedVersion.current)} onClick={() => void flush()}>
            Save draft
          </Button>
          <Button disabled={locked || pending} onClick={() => setPublishOpen(true)}>
            {role === "hod" && approvalOn ? "Send for approval" : "Publish"}
          </Button>
        </div>
      </div>

      <div className="flex gap-1 border-b border-line xl:hidden" role="tablist" aria-label="Editor view">
        {(
          [
            ["canvas", "Your page"],
            ["tools", "Sections and settings"],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            role="tab"
            type="button"
            aria-selected={view === v}
            onClick={() => setView(v)}
            className={clsx("font-ui min-h-11 border-b-2 px-4 text-sm font-semibold", view === v ? "border-rose text-ink" : "border-transparent text-muted")}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5">
        <div
          className={clsx(
            "space-y-3 xl:fixed xl:top-0 xl:right-0 xl:z-40 xl:h-dvh xl:w-[27rem] xl:overflow-y-auto xl:border-l xl:border-line-strong xl:bg-paper xl:p-4 xl:shadow-2xl",
            view !== "tools" && "max-xl:hidden",
            !toolsOpen && "xl:hidden",
          )}
        >
          <div className="hidden items-center justify-between xl:flex">
            <p className="font-display text-lg font-bold text-ink">Sections and settings</p>
            <button type="button" onClick={() => setToolsOpen(false)} className="font-ui min-h-10 rounded-[4px] border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-paper-2">
              Close
            </button>
          </div>
          <div className="flex gap-1 border-b border-line" role="tablist" aria-label="Page tools">
            {(
              [
                ["sections", "Sections"],
                ["settings", "Page settings"],
                ["history", "History"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                role="tab"
                type="button"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={clsx("font-ui min-h-11 border-b-2 px-3 text-sm font-semibold", tab === k ? "border-rose text-ink" : "border-transparent text-muted hover:text-ink")}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "sections" && (
            <fieldset disabled={locked} className="min-w-0 space-y-3 disabled:opacity-70">
              <legend className="sr-only">Sections of this page</legend>
              <DndContext id={`dnd-${page.id}`} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                <SortableContext items={sections.map((s) => s.id)} strategy={verticalListSortingStrategy}>
                  <ol className="space-y-2">
                    {sections.map((s, i) => (
                      <SortableRow
                        key={s.id}
                        section={s}
                        index={i}
                        count={sections.length}
                        selected={selectedId === s.id}
                        error={errors[s.id]}
                        onSelect={() => select(selectedId === s.id ? null : s.id)}
                        onMove={(d) => move(s.id, d)}
                      >
                        {selectedId === s.id && (
                          <div ref={panelRef} className="space-y-3 border-t border-line p-3">
                            <div className="flex flex-wrap items-center gap-1">
                              <Button type="button" variant="secondary" className="min-h-9 px-3 py-1 text-xs" onClick={() => mutate((cur) => cur.map((x) => (x.id === s.id ? { ...x, hidden: !x.hidden } : x)))}>
                                {s.hidden ? <Eye aria-hidden className="size-4" /> : <EyeOff aria-hidden className="size-4" />}
                                {s.hidden ? "Show on the page" : "Hide from the page"}
                              </Button>
                              <Button type="button" variant="secondary" className="min-h-9 px-3 py-1 text-xs" onClick={() => duplicate(s.id)}>
                                <Copy aria-hidden className="size-4" />
                                Duplicate
                              </Button>
                              {confirmDelete === s.id ? (
                                <span className="flex items-center gap-1" role="group" aria-label="Confirm delete">
                                  <Button type="button" variant="danger" className="min-h-9 px-3 py-1 text-xs" onClick={() => remove(s.id)}>
                                    Yes, delete it
                                  </Button>
                                  <Button type="button" variant="ghost" className="min-h-9 px-3 py-1 text-xs" onClick={() => setConfirmDelete(null)}>
                                    Keep
                                  </Button>
                                </span>
                              ) : (
                                <Button type="button" variant="ghost" className="min-h-9 px-3 py-1 text-xs text-[#a4262c]" onClick={() => setConfirmDelete(s.id)}>
                                  <Trash2 aria-hidden className="size-4" />
                                  Delete
                                </Button>
                              )}
                            </div>
                            {errors[s.id] && (
                              <p role="alert" className="rounded-[4px] bg-[#fbe9ea] px-3 py-2 text-sm font-medium text-[#6b1519]">
                                {errors[s.id]}
                              </p>
                            )}
                            <SectionForm
                              type={s.type}
                              data={s.data}
                              media={media}
                              onMedia={onMedia}
                              onChange={(data) => mutate((cur) => cur.map((x) => (x.id === s.id ? { ...x, data } : x)))}
                            />
                          </div>
                        )}
                      </SortableRow>
                    ))}
                  </ol>
                </SortableContext>
              </DndContext>
              {sections.length === 0 && <p className="rounded-[6px] border border-dashed border-line-strong bg-surface p-4 text-sm text-muted">This page has no sections yet. Add one below.</p>}
              <div>
                <Button type="button" variant="secondary" aria-expanded={adding} onClick={() => setAdding((v) => !v)}>
                  <Plus aria-hidden className="size-4" />
                  Add a section
                </Button>
                {adding && (
                  <ul className="mt-2 grid gap-1.5 rounded-[6px] border border-line bg-surface p-2">
                    {SECTION_TYPES.map((t) => (
                      <li key={t}>
                        <button type="button" onClick={() => add(t)} className="block min-h-11 w-full rounded-[4px] px-3 py-1.5 text-left hover:bg-paper-2">
                          <span className="font-ui block text-sm font-semibold text-ink">{SECTION_META[t].label}</span>
                          <span className="block text-sm text-muted">{SECTION_META[t].hint}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </fieldset>
          )}

          {tab === "settings" && <SettingsPanel page={page} locked={locked} role={role} status={page.status} onDone={(m) => setMessage(m)} />}
          {tab === "history" && <HistoryPanel pageId={page.id} versions={props.versions} locked={locked} onMessage={setMessage} />}
        </div>

        <div className={clsx("min-w-0 xl:sticky xl:top-4", view === "tools" && "max-xl:hidden")}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-ink">Your page</h2>
              <p className="text-sm text-muted">{locked ? "This page is waiting for approval and cannot be changed." : "Click any text to change it. Click a picture to replace it. Click a section to move, copy or hide it."}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex" role="group" aria-label="Undo and redo">
                <IconToggle label="Undo (Ctrl+Z)" pressed={false} disabled={locked || histSize.u === 0} onClick={() => undo(-1)}>
                  <Undo2 aria-hidden className="size-4" />
                  Undo
                </IconToggle>
                <IconToggle label="Redo (Ctrl+Y)" pressed={false} disabled={locked || histSize.r === 0} onClick={() => undo(1)}>
                  <Redo2 aria-hidden className="size-4" />
                  Redo
                </IconToggle>
              </div>
              <button
                type="button"
                aria-expanded={toolsOpen}
                onClick={() => setToolsOpen((v) => !v)}
                className="font-ui hidden min-h-10 items-center gap-1.5 rounded-[4px] border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-paper-2 xl:flex"
              >
                <Settings2 aria-hidden className="size-4" />
                Sections and settings
              </button>
              <div className="flex" role="group" aria-label="Page width">
                <IconToggle label="Desktop width" pressed={mode === "desktop"} onClick={() => setMode("desktop")}>
                  <Monitor aria-hidden className="size-4" />
                  Desktop
                </IconToggle>
                <IconToggle label="Phone width" pressed={mode === "phone"} onClick={() => setMode("phone")}>
                  <Smartphone aria-hidden className="size-4" />
                  Phone
                </IconToggle>
              </div>
            </div>
          </div>
          <div
            data-edit-canvas={locked ? undefined : "1"}
            className="overflow-hidden rounded-[6px] border border-line-strong bg-paper xl:max-h-[calc(100dvh-9rem)] xl:overflow-y-auto"
            onClickCapture={(e) => {
              const t = e.target as HTMLElement;
              const sec = t.closest<HTMLElement>("[data-section-id]");
              if (sec) selectOnCanvas(sec.dataset.sectionId ?? null);
              else if (!t.closest("[data-edit-ui]")) selectOnCanvas(null);
              if (t.closest("a")) e.preventDefault(); // links never navigate inside the editor
            }}
            onSubmitCapture={(e) => e.preventDefault()}
          >
            <CanvasFrame mode={mode}>
              <PageBody
                title={title}
                crumbs={crumbs}
                sections={sections}
                ctx={ctx}
                autoNews={page.isSiteHome}
                titleEd={locked ? undefined : titleEd}
                renderSection={(s, node) => {
                  const idx = sections.findIndex((x) => x.id === s.id);
                  const on = selectedId === s.id;
                  return (
                    <div className={clsx("group/sec relative", on && "outline-2 -outline-offset-2 outline-rose outline-dashed", !on && !locked && "hover:outline-1 hover:-outline-offset-1 hover:outline-line-strong hover:outline-dashed", s.hidden && "opacity-45")}>
                      {s.hidden && <p className="font-ui bg-[#fdf0e3] px-3 py-1 text-xs font-semibold text-[#7a4300]">Hidden: visitors do not see this section</p>}
                      {on && !locked && (
                        <SectionToolbar
                          label={SECTION_META[s.type as SectionType]?.label ?? "Section"}
                          index={idx}
                          count={sections.length}
                          hidden={!!s.hidden}
                          confirming={confirmDelete === s.id}
                          onMove={(d) => move(s.id, d)}
                          onDuplicate={() => duplicate(s.id)}
                          onToggleHidden={() => mutate((cur) => cur.map((x) => (x.id === s.id ? { ...x, hidden: !x.hidden } : x)))}
                          onAskDelete={() => setConfirmDelete(s.id)}
                          onCancelDelete={() => setConfirmDelete(null)}
                          onDelete={() => remove(s.id)}
                          onSettings={() => select(s.id, true)}
                        />
                      )}
                      {node}
                    </div>
                  );
                }}
              />
            </CanvasFrame>
          </div>
        </div>
      </div>

      <MediaPicker
        open={!!pick}
        onClose={() => setPick(null)}
        type={(pick?.type === "file" ? "all" : pick?.type) as PickerType | undefined}
        multiple={!!pick && Array.isArray(getIn(sectionsRef.current.find((x) => x.id === pick.sectionId)?.data, pick.path.split(".")))}
        onPick={applyPick}
      />

      <PublishDialog
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        note={note}
        setNote={setNote}
        onConfirm={publish}
        busy={pending}
        approval={role === "hod" && approvalOn}
        alreadyLive={page.status === "published"}
        isLibrarianHome={page.isSiteHome}
      />
    </div>
  );
}

function IconToggle({ label, pressed, onClick, disabled, children }: { label: string; pressed: boolean; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={clsx(
        "font-ui flex min-h-10 items-center gap-1.5 border border-line-strong px-3 text-sm font-semibold first:rounded-l-[4px] last:rounded-r-[4px] not-first:border-l-0 disabled:opacity-40",
        pressed ? "bg-ink text-on-ink" : "bg-surface text-ink enabled:hover:bg-paper-2",
      )}
    >
      {children}
    </button>
  );
}

/** The small bar that appears on the selected section of the page. */
function SectionToolbar({
  label,
  index,
  count,
  hidden,
  confirming,
  onMove,
  onDuplicate,
  onToggleHidden,
  onAskDelete,
  onCancelDelete,
  onDelete,
  onSettings,
}: {
  label: string;
  index: number;
  count: number;
  hidden: boolean;
  confirming: boolean;
  onMove: (d: -1 | 1) => void;
  onDuplicate: () => void;
  onToggleHidden: () => void;
  onAskDelete: () => void;
  onCancelDelete: () => void;
  onDelete: () => void;
  onSettings: () => void;
}) {
  const b = "font-ui flex size-9 items-center justify-center rounded-[4px] text-xs font-semibold text-white hover:bg-white/15 disabled:opacity-35 disabled:hover:bg-transparent";
  return (
    <div data-edit-ui role="toolbar" aria-label={`${label} section tools`} className={clsx("absolute right-3 z-30 flex flex-wrap items-center justify-end gap-0.5 rounded-[6px] bg-[#201e3e] p-1 shadow-md", index === 0 ? "top-2" : "-top-5")}>
      <button type="button" className={b} aria-label="Move this section up" title="Move up" disabled={index === 0} onClick={() => onMove(-1)}>
        <ArrowUp aria-hidden className="size-4" />
      </button>
      <button type="button" className={b} aria-label="Move this section down" title="Move down" disabled={index === count - 1} onClick={() => onMove(1)}>
        <ArrowDown aria-hidden className="size-4" />
      </button>
      <button type="button" className={b} aria-label="Section settings" title="Settings (links, columns, options)" onClick={onSettings}>
        <Settings2 aria-hidden className="size-4" />
      </button>
      <button type="button" className={b} aria-label="Copy this section" title="Copy" onClick={onDuplicate}>
        <Copy aria-hidden className="size-4" />
      </button>
      <button type="button" className={b} aria-label={hidden ? "Show this section" : "Hide this section"} title={hidden ? "Show" : "Hide"} onClick={onToggleHidden}>
        {hidden ? <Eye aria-hidden className="size-4" /> : <EyeOff aria-hidden className="size-4" />}
      </button>
      {confirming ? (
        <>
          <button type="button" className={clsx(b, "w-auto bg-[#a4262c] px-2.5 hover:bg-[#a4262c]")} onClick={onDelete}>
            Yes, delete
          </button>
          <button type="button" className={clsx(b, "w-auto px-2.5")} onClick={onCancelDelete}>
            Keep
          </button>
        </>
      ) : (
        <button type="button" className={b} aria-label="Delete this section" title="Delete" onClick={onAskDelete}>
          <Trash2 aria-hidden className="size-4" />
        </button>
      )}
    </div>
  );
}

function SortableRow({
  section,
  index,
  count,
  selected,
  error,
  onSelect,
  onMove,
  children,
}: {
  section: Section;
  index: number;
  count: number;
  selected: boolean;
  error?: string;
  onSelect: () => void;
  onMove: (d: -1 | 1) => void;
  children?: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: section.id });
  const summary = sectionSummary(section.type, section.data);
  const label = SECTION_META[section.type].label;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={clsx("rounded-[6px] border bg-surface", selected ? "border-rose" : "border-line", isDragging && "z-20 shadow-lg", section.hidden && "opacity-70", error && "border-[#a4262c]")}
    >
      <div className="flex items-center">
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Drag section ${index + 1}, ${label}, to reorder. With the keyboard, press Space, then the arrow keys, then Space.`}
          className="flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-l-[6px] text-muted hover:bg-paper-2 hover:text-ink active:cursor-grabbing"
        >
          <GripVertical aria-hidden className="size-5" />
        </button>
        <button type="button" onClick={onSelect} aria-expanded={selected} className="min-h-11 min-w-0 flex-1 px-1 text-left">
          <span className="font-ui flex items-center gap-2 text-sm font-semibold text-ink">
            <span className="truncate">{label}</span>
            {section.hidden && <Tag>Hidden</Tag>}
            {error && <Tag tone="bad">Needs a fix</Tag>}
          </span>
          {summary && <span className="block truncate text-xs text-muted">{summary}</span>}
        </button>
        <IconBtn label={`Move section ${index + 1} up`} disabled={index === 0} onClick={() => onMove(-1)}>
          <ArrowUp aria-hidden className="size-4" />
        </IconBtn>
        <IconBtn label={`Move section ${index + 1} down`} disabled={index === count - 1} onClick={() => onMove(1)}>
          <ArrowDown aria-hidden className="size-4" />
        </IconBtn>
      </div>
      {children}
    </li>
  );
}

/** The page at full size. Phone mode is a real 390 px wide column; layout uses container queries, so it behaves like a phone. */
function CanvasFrame({ mode, children }: { mode: "desktop" | "phone"; children: React.ReactNode }) {
  return <div className={clsx("bg-paper", mode === "phone" ? "mx-auto w-[390px] max-w-full border-x border-line-strong" : "w-full")}>{children}</div>;
}

function PublishDialog({
  open,
  onClose,
  note,
  setNote,
  onConfirm,
  busy,
  approval,
  alreadyLive,
}: {
  open: boolean;
  onClose: () => void;
  note: string;
  setNote: (v: string) => void;
  onConfirm: () => void;
  busy: boolean;
  approval: boolean;
  alreadyLive: boolean;
  isLibrarianHome?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-labelledby={`${id}-t`} onClose={onClose} className="m-auto w-[min(32rem,calc(100vw-1.5rem))] rounded-[6px] border border-line-strong bg-surface p-0 text-text backdrop:bg-black/50">
      <div className="space-y-4 p-5">
        <h2 id={`${id}-t`} className="font-display text-xl font-bold text-ink">
          {approval ? "Send this page for approval" : alreadyLive ? "Publish a new version" : "Publish this page"}
        </h2>
        <p className="text-muted">
          {approval
            ? "The librarian will look at your draft and approve it or send it back. Nothing changes on the website until then."
            : "Visitors will see your draft straight away. The version that is live now is kept in the history, so you can go back to it."}
        </p>
        <Field label="Note (optional)" htmlFor={`${id}-n`} hint="A few words about what changed. Shown in the history.">
          <Input id={`${id}-n`} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" onClick={onConfirm} disabled={busy}>
            <Check aria-hidden className="size-4" />
            {busy ? "Working..." : approval ? "Send for approval" : "Publish now"}
          </Button>
        </div>
      </div>
    </dialog>
  );
}

function SettingsPanel({
  page,
  locked,
  role,
  status,
  onDone,
}: {
  page: EditorProps["page"];
  locked: boolean;
  role: "librarian" | "hod";
  status: "draft" | "published";
  onDone: (m: { tone: "ok" | "error" | "info"; text: string }) => void;
}) {
  const router = useRouter();
  const [slug, setSlug] = useState(page.slug);
  const [showInMenu, setShowInMenu] = useState(page.showInMenu);
  const [visibility, setVisibility] = useState(page.visibility);
  const [pending, start] = useTransition();
  const id = useId();
  const home = page.slug === "home";
  return (
    <fieldset disabled={locked || pending} className="min-w-0 space-y-3">
      <legend className="sr-only">Page settings</legend>
      <p className="text-sm text-muted">
        {page.departmentName ? (
          <>
            Department: <strong className="text-ink">{page.departmentName}</strong>. {role === "hod" ? "Your department is fixed." : "A page cannot move to another department."}
          </>
        ) : (
          "This is a page of the main library site."
        )}
      </p>
      <Field label="Web address" htmlFor={`${id}-s`} hint={home ? "The address of a home page cannot change." : status === "published" ? "Changing the address of a live page breaks old links to it." : "Letters, numbers and dashes."}>
        <Input id={`${id}-s`} value={slug} maxLength={60} disabled={home} onChange={(e) => setSlug(e.target.value)} />
      </Field>
      <CheckField label="Show in the menu" checked={showInMenu} onChange={setShowInMenu} hint={home ? "The home page is always the first menu item." : undefined} />
      <SelectField
        label="Visibility"
        value={visibility}
        onChange={(v) => setVisibility(v)}
        options={[
          { value: "public", label: "Visible (when published)" },
          { value: "hidden", label: "Hidden: visitors see page not found" },
        ]}
      />
      <Button
        type="button"
        onClick={() =>
          start(async () => {
            const res = await updatePageSettingsAction({ pageId: page.id, slug, showInMenu, visibility });
            if (!res.ok) return onDone({ tone: "error", text: res.error });
            setSlug(res.slug);
            onDone({ tone: "ok", text: "Page settings saved." });
            router.refresh();
          })
        }
      >
        Save settings
      </Button>
      {status === "published" && !home && (
        <div className="border-t border-line pt-3">
          <p className="mb-2 text-sm text-muted">Take this page off the website. The draft and the history are kept.</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              start(async () => {
                const res = await unpublishPageAction(page.id);
                onDone(res.ok ? { tone: "ok", text: "The page is no longer on the website." } : { tone: "error", text: res.error });
                router.refresh();
              })
            }
          >
            Take offline
          </Button>
        </div>
      )}
    </fieldset>
  );
}

function HistoryPanel({ pageId, versions, locked, onMessage }: { pageId: string; versions: EditorVersion[]; locked: boolean; onMessage: (m: { tone: "ok" | "error" | "info"; text: string }) => void }) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!versions.length)
    return (
      <p className="rounded-[6px] border border-dashed border-line-strong bg-surface p-4 text-sm text-muted">
        <History aria-hidden className="mr-1 inline size-4" />
        Nothing has been published yet. Each time you publish, the version is saved here.
      </p>
    );
  return (
    <ol className="space-y-2">
      {versions.map((v) => (
        <li key={v.id} className="rounded-[6px] border border-line bg-surface p-3">
          <p className="font-ui flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
            {fmtDateTime(v.publishedAt)}
            {v.current && <Tag tone="ok">Live now</Tag>}
          </p>
          <p className="text-sm text-muted">By {v.by}</p>
          {v.note && <p className="mt-1 text-sm text-text">{v.note}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <a href={`/preview/${pageId}?version=${v.id}`} target="_blank" rel="noopener" className="font-ui inline-flex min-h-9 items-center rounded-[4px] border border-line-strong px-3 text-xs font-semibold text-ink hover:bg-paper-2">
              View
            </a>
            {!v.current &&
              (confirm === v.id ? (
                <>
                  <Button
                    type="button"
                    className="min-h-9 px-3 py-1 text-xs"
                    disabled={pending || locked}
                    onClick={() =>
                      start(async () => {
                        const res = await rollbackAction({ pageId, versionId: v.id });
                        if (!res.ok) return onMessage({ tone: "error", text: res.error });
                        window.location.reload();
                      })
                    }
                  >
                    Yes, restore and publish
                  </Button>
                  <Button type="button" variant="ghost" className="min-h-9 px-3 py-1 text-xs" onClick={() => setConfirm(null)}>
                    Cancel
                  </Button>
                </>
              ) : (
                <Button type="button" variant="secondary" className="min-h-9 px-3 py-1 text-xs" disabled={locked} onClick={() => setConfirm(v.id)}>
                  Restore this version
                </Button>
              ))}
          </div>
        </li>
      ))}
    </ol>
  );
}
