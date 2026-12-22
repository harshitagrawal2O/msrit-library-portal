"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Alert, Button, fmtBytes } from "@/components/ui";

type Props = {
  code: string;
  allowedTypes: string[];
  maxSizeMb: number;
  maxFiles: number;
  late: boolean;
  lastVersion: number;
};
type Saved = { uploadId: string; files: { name: string; size: number; lastModified: number }[] };
type Phase = "pick" | "sending" | "finishing";

const extOf = (n: string) => (n.includes(".") ? n.split(".").pop()!.toLowerCase() : "");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sameFiles = (a: Saved["files"], files: File[]) => a.length === files.length && a.every((x, i) => x.name === files[i].name && x.size === files[i].size);

class Fatal extends Error {
  restart: boolean;
  constructor(msg: string, restart = false) {
    super(msg);
    this.restart = restart;
  }
}

export function Uploader({ code, allowedTypes, maxSizeMb, maxFiles, late, lastVersion }: Props) {
  const router = useRouter();
  const storeKey = `upload:${code}`;
  const [files, setFiles] = useState<File[]>([]);
  const [problem, setProblem] = useState("");
  const [phase, setPhase] = useState<Phase>("pick");
  const [sent, setSent] = useState(0);
  const [status, setStatus] = useState("");
  const [dragging, setDragging] = useState(false);
  const [pendingResume, setPendingResume] = useState<Saved | null>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const cancelled = useRef(false);
  const total = files.reduce((a, f) => a + f.size, 0);
  const accept = allowedTypes.map((t) => `.${t}`).join(",");
  const photosOk = allowedTypes.includes("jpg") || allowedTypes.includes("png");

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(storeKey);
      if (raw) setPendingResume(JSON.parse(raw) as Saved);
    } catch {
      /* private mode: no resume across refresh, uploads still work */
    }
  }, [storeKey]);

  function check(list: File[]): string {
    if (list.length > maxFiles) return `You can upload up to ${maxFiles} file${maxFiles === 1 ? "" : "s"} at a time.`;
    for (const f of list) {
      const ext = extOf(f.name);
      if (!allowedTypes.includes(ext)) return `${f.name}: this file type is not allowed. Use ${allowedTypes.join(", ").toUpperCase()}.`;
      if (f.size === 0) return `${f.name} is empty.`;
      if (f.size > maxSizeMb * 1024 * 1024) return `${f.name} is ${fmtBytes(f.size)}. The limit is ${maxSizeMb} MB per file.`;
    }
    return "";
  }

  function add(list: FileList | File[] | null, fromCamera = false) {
    if (!list || !list.length) return;
    const incoming = Array.from(list).map((f) => {
      if (fromCamera && !extOf(f.name) && f.type === "image/jpeg") return new File([f], `photo-${Date.now()}.jpg`, { type: f.type });
      if (fromCamera && !extOf(f.name) && f.type === "image/png") return new File([f], `photo-${Date.now()}.png`, { type: f.type });
      return f;
    });
    const next = [...files];
    for (const f of incoming) if (!next.some((x) => x.name === f.name && x.size === f.size)) next.push(f);
    const p = check(next);
    setProblem(p);
    if (!p) setFiles(next);
    else if (next.length <= maxFiles) setFiles(next.filter((f) => check([f]) === ""));
  }

  function remove(i: number) {
    const next = files.filter((_, j) => j !== i);
    setFiles(next);
    setProblem(check(next));
  }

  const save = (s: Saved | null) => {
    try {
      if (s) sessionStorage.setItem(storeKey, JSON.stringify(s));
      else sessionStorage.removeItem(storeKey);
    } catch {
      /* ignore */
    }
  };

  async function api(path: string, init?: RequestInit) {
    const res = await fetch(path, { ...init, headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers } });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { res, data };
  }

  /** Send one chunk; returns the server's new size. Retries on a weak connection and re-syncs the offset after a conflict. */
  function sendChunk(uploadId: string, index: number, offset: number, blob: Blob, onProgress: (bytes: number) => void): Promise<{ kind: "ok" | "conflict" | "retry"; received?: number }> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhrRef.current = xhr;
      xhr.open("PATCH", `/api/uploads/${uploadId}?file=${index}&offset=${offset}`);
      xhr.setRequestHeader("Content-Type", "application/octet-stream");
      xhr.timeout = 120_000;
      xhr.upload.onprogress = (e) => onProgress(e.loaded);
      xhr.onload = () => {
        let body: { received?: number; error?: string } = {};
        try {
          body = JSON.parse(xhr.responseText);
        } catch {
          /* not json */
        }
        if (xhr.status === 200 && typeof body.received === "number") resolve({ kind: "ok", received: body.received });
        else if (xhr.status === 409 && typeof body.received === "number") resolve({ kind: "conflict", received: body.received });
        else if (xhr.status >= 500 || xhr.status === 408 || xhr.status === 429) resolve({ kind: "retry" });
        else reject(new Fatal(body.error ?? "The upload was refused. Please start again.", xhr.status === 404 || xhr.status === 413));
      };
      xhr.onerror = () => resolve({ kind: "retry" });
      xhr.ontimeout = () => resolve({ kind: "retry" });
      xhr.onabort = () => reject(new Fatal("Cancelled."));
      xhr.send(blob);
    });
  }

  async function waitOnline() {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setStatus("You are offline. The upload will continue when your connection is back.");
      await new Promise<void>((r) => window.addEventListener("online", () => r(), { once: true }));
    }
  }

  async function begin() {
    const p = check(files);
    if (p || !files.length) {
      setProblem(p || "Choose at least one file.");
      return;
    }
    setProblem("");
    cancelled.current = false;
    setPhase("sending");
    setSent(0);
    setStatus("Starting");
    try {
      // 1. resume an earlier upload of the same files, or start a new one
      let uploadId = "";
      let chunk = 2 * 1024 * 1024;
      let received: number[] = files.map(() => 0);
      const saved = pendingResume;
      if (saved && sameFiles(saved.files, files)) {
        const { res, data } = await api(`/api/uploads/${saved.uploadId}`);
        if (res.ok && data) {
          uploadId = saved.uploadId;
          received = (data.files as { received: number }[]).map((f) => f.received);
          setStatus("Continuing where you stopped");
        }
      }
      if (!uploadId) {
        if (saved) await api(`/api/uploads/${saved.uploadId}`, { method: "DELETE" }).catch(() => undefined);
        save(null);
        setPendingResume(null);
        const { res, data } = await api("/api/uploads", { method: "POST", body: JSON.stringify({ code, files: files.map((f) => ({ name: f.name, size: f.size })) }) });
        if (!res.ok || !data) throw new Fatal(String(data?.error ?? "The upload could not be started. Please try again."));
        uploadId = String(data.uploadId);
        chunk = Number(data.chunkBytes) || chunk;
      }
      save({ uploadId, files: files.map((f) => ({ name: f.name, size: f.size, lastModified: f.lastModified })) });

      // 2. send every file in chunks. Progress = bytes of finished files + the offset inside the current one.
      for (let i = 0; i < files.length; i++) {
        const prior = files.slice(0, i).reduce((a, f) => a + f.size, 0);
        let offset = received[i];
        let failures = 0;
        setSent(prior + offset);
        while (offset < files[i].size) {
          if (cancelled.current) throw new Fatal("Cancelled.");
          await waitOnline();
          const end = Math.min(offset + chunk, files[i].size);
          setStatus(`Uploading ${files[i].name}`);
          const r = await sendChunk(uploadId, i, offset, files[i].slice(offset, end), (b) => setSent(prior + offset + b));
          if (r.kind === "ok") {
            offset = r.received ?? end;
            failures = 0;
          } else if (r.kind === "conflict") {
            offset = r.received ?? 0; // the server holds a different amount than we thought: carry on from its number
          } else {
            failures++;
            if (failures > 12) throw new Fatal("The connection keeps dropping. Your progress is saved: reload this page and choose the same files to continue.");
            setStatus("Connection problem. Trying again");
            await sleep(Math.min(1000 * 2 ** Math.min(failures, 4), 15_000));
          }
          setSent(prior + offset);
        }
      }

      // 3. finalize (retry once on a dropped connection: a repeated call returns the same receipt)
      setPhase("finishing");
      setStatus("Checking and saving your files");
      let result: { res: Response; data: Record<string, unknown> | null } | null = null;
      for (let attempt = 0; attempt < 4 && !result; attempt++) {
        try {
          result = await api(`/api/uploads/${uploadId}/finalize`, { method: "POST" });
        } catch {
          await waitOnline();
          await sleep(1500);
        }
      }
      if (!result) throw new Fatal("We could not confirm that your files were saved. Reload the page and choose the same files to try again.");
      if (!result.res.ok || !result.data) {
        const restart = result.data?.restart === true;
        throw new Fatal(String(result.data?.error ?? "Your files could not be saved."), restart);
      }
      save(null);
      router.push(`/s/${code}/done/${String(result.data.receiptCode)}`);
    } catch (e) {
      const err = e instanceof Fatal ? e : new Fatal("Something went wrong. Please try again.");
      if (err.restart) save(null);
      if (err.restart) setPendingResume(null);
      setProblem(err.message);
      setPhase("pick");
      setStatus("");
    }
  }

  async function cancel() {
    cancelled.current = true;
    xhrRef.current?.abort();
    const raw = (() => {
      try {
        return sessionStorage.getItem(storeKey);
      } catch {
        return null;
      }
    })();
    if (raw) {
      const s = JSON.parse(raw) as Saved;
      await fetch(`/api/uploads/${s.uploadId}`, { method: "DELETE" }).catch(() => undefined);
      save(null);
    }
    setPendingResume(null);
    setPhase("pick");
    setSent(0);
  }

  const busy = phase !== "pick";
  const pct = total ? Math.min(100, Math.round((sent / total) * 100)) : 0;

  return (
    <div className="space-y-4">
      {late && <Alert tone="warn">The deadline has passed. You can still upload, and your work will be marked Late.</Alert>}
      {lastVersion > 0 && !busy && <Alert tone="info">You already submitted version {lastVersion}. This upload will be saved as version {lastVersion + 1}. Your earlier version is kept.</Alert>}
      {pendingResume && !busy && (
        <Alert tone="info">
          An upload did not finish ({pendingResume.files.map((f) => f.name).join(", ")}). Choose the same file{pendingResume.files.length === 1 ? "" : "s"} again and it continues from where it stopped.
        </Alert>
      )}
      {problem && <Alert tone="error">{problem}</Alert>}

      {!busy && (
        <>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              add(e.dataTransfer.files);
            }}
            className={`rounded-[6px] border-2 border-dashed p-5 text-center ${dragging ? "border-rose bg-rose-soft" : "border-line-strong bg-surface"}`}
          >
            <p className="font-display text-base font-bold text-ink">Choose your file{maxFiles === 1 ? "" : "s"}</p>
            <p className="mt-1 text-sm text-muted">
              {allowedTypes.join(", ").toUpperCase()}. Up to {maxFiles} file{maxFiles === 1 ? "" : "s"}, {maxSizeMb} MB each.
            </p>
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:justify-center">
              <label className="font-ui inline-flex min-h-12 cursor-pointer items-center justify-center rounded-[4px] border border-rose bg-rose px-5 text-sm font-semibold text-on-rose hover:bg-rose-2 has-[:focus-visible]:outline-2">
                Choose files
                <input type="file" multiple={maxFiles > 1} accept={accept} className="sr-only" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
              </label>
              {photosOk && (
                <label className="font-ui inline-flex min-h-12 cursor-pointer items-center justify-center rounded-[4px] border border-line-strong bg-surface px-5 text-sm font-semibold text-ink hover:bg-paper-2 has-[:focus-visible]:outline-2">
                  Take a photo
                  <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { add(e.target.files, true); e.target.value = ""; }} />
                </label>
              )}
            </div>
            <p className="mt-3 hidden text-xs text-muted sm:block">Or drag files here.</p>
          </div>
        </>
      )}

      {files.length > 0 && (
        <ul className="space-y-2" aria-label="Files to upload">
          {files.map((f, i) => (
            <li key={f.name + f.size} className="flex items-center justify-between gap-3 rounded-[4px] border border-line bg-surface px-3 py-2.5">
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-ink">{f.name}</span>
                <span className="text-xs text-muted">{fmtBytes(f.size)}</span>
              </span>
              {!busy && (
                <button type="button" onClick={() => remove(i)} className="font-ui min-h-11 shrink-0 px-2 text-sm font-semibold text-[#a4262c] underline" aria-label={`Remove ${f.name}`}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {busy && (
        <div className="space-y-2" aria-live="polite">
          <div className="flex justify-between text-sm">
            <span>{status}</span>
            <span className="font-semibold">{phase === "finishing" ? "100%" : `${pct}%`}</span>
          </div>
          <div className="h-3 overflow-hidden rounded-[2px] bg-paper-2" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={phase === "finishing" ? 100 : pct} aria-label="Upload progress">
            <div className="h-full bg-rose transition-[width]" style={{ width: `${phase === "finishing" ? 100 : pct}%` }} />
          </div>
          <p className="text-xs text-muted">
            {fmtBytes(Math.min(sent, total))} of {fmtBytes(total)}. Keep this page open. If your connection drops, it carries on by itself.
          </p>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        {!busy ? (
          <Button type="button" onClick={begin} disabled={!files.length} className="min-h-12 w-full text-base sm:w-auto">
            Upload {files.length > 1 ? `${files.length} files` : "file"}
          </Button>
        ) : (
          phase === "sending" && (
            <Button type="button" variant="secondary" onClick={cancel} className="min-h-12 w-full sm:w-auto">
              Cancel upload
            </Button>
          )
        )}
      </div>
    </div>
  );
}
