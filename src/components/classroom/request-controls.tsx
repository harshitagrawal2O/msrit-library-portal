"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Alert, Button, Field, Input, Textarea } from "@/components/ui";
import {
  addUsnsAction,
  closeRequestAction,
  removeQuestionFileAction,
  removeUsnAction,
  reopenRequestAction,
  updateRequestAction,
  type ActionResult,
} from "@/lib/classroom/actions";
import { QUESTION_MAX_FILES, QUESTION_MAX_MB, QUESTION_TYPES } from "@/lib/classroom/config";

function Result({ r }: { r: ActionResult | null }) {
  if (!r) return null;
  return (
    <div className="space-y-2" aria-live="polite">
      {r.error && <Alert tone="error">{r.error}</Alert>}
      {r.ok && r.message && <Alert tone="ok">{r.message}</Alert>}
      {r.report && r.report.invalid.length > 0 && (
        <Alert tone="error">
          Not a valid USN: <span className="break-words font-mono text-xs">{r.report.invalid.join("  ")}</span>
        </Alert>
      )}
      {r.report && r.report.duplicates.length > 0 && (
        <Alert tone="warn">
          Already listed or repeated, not added twice: <span className="break-words font-mono text-xs">{r.report.duplicates.join("  ")}</span>
        </Alert>
      )}
    </div>
  );
}

export function EditRequestForm({ id, title, questionText, dueAt }: { id: string; title: string; questionText: string; dueAt: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [f, setF] = useState({ title, questionText, dueAt });
  const [r, setR] = useState<ActionResult | null>(null);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await updateRequestAction({ id, ...f });
          setR(res);
          if (res.ok) router.refresh();
        });
      }}
    >
      <Result r={r} />
      <Field label="Title" htmlFor="e-title" error={r?.fieldErrors?.title}>
        <Input id="e-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={160} required />
      </Field>
      <Field label="Question or instructions" htmlFor="e-q" error={r?.fieldErrors?.questionText}>
        <Textarea id="e-q" rows={5} value={f.questionText} onChange={(e) => setF({ ...f, questionText: e.target.value })} />
      </Field>
      <Field label="Due date and time (India time)" htmlFor="e-due" hint="You can extend the deadline while the request is open." error={r?.fieldErrors?.dueAt}>
        <Input id="e-due" type="datetime-local" value={f.dueAt} onChange={(e) => setF({ ...f, dueAt: e.target.value })} required />
      </Field>
      <Button type="submit" disabled={pending}>
        {pending ? "Saving" : "Save changes"}
      </Button>
    </form>
  );
}

export function CloseReopen({ id, status, canReopen }: { id: string; status: "open" | "closed"; canReopen: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [r, setR] = useState<ActionResult | null>(null);
  const [confirm, setConfirm] = useState(false);
  if (status === "closed" && !canReopen) return null;
  return (
    <div className="space-y-3">
      <Result r={r} />
      {status === "open" ? (
        confirm ? (
          <div className="space-y-2 rounded-[4px] border border-line p-3">
            <p className="text-sm">Close this request now? Students will no longer be able to submit.</p>
            <div className="flex gap-2">
              <Button
                variant="danger"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    setR(await closeRequestAction(id));
                    setConfirm(false);
                    router.refresh();
                  })
                }
              >
                Yes, close it
              </Button>
              <Button variant="secondary" onClick={() => setConfirm(false)}>
                Keep it open
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="secondary" onClick={() => setConfirm(true)}>
            Close request now
          </Button>
        )
      ) : (
        <Button
          variant="secondary"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await reopenRequestAction(id);
              setR(res);
              router.refresh();
            })
          }
        >
          Reopen request
        </Button>
      )}
    </div>
  );
}

export function AddUsnsForm({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [pasteText, setPaste] = useState("");
  const [csvText, setCsv] = useState("");
  const [r, setR] = useState<ActionResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await addUsnsAction({ id, pasteText, csvText });
          setR(res);
          if (res.ok) {
            setPaste("");
            setCsv("");
            if (fileRef.current) fileRef.current.value = "";
            router.refresh();
          }
        });
      }}
    >
      <Result r={r} />
      <Field label="Add USNs" htmlFor="add-usn" hint="Paste a list (new lines or commas), or choose a CSV below.">
        <Textarea id="add-usn" rows={3} value={pasteText} onChange={(e) => setPaste(e.target.value)} spellCheck={false} className="font-mono text-sm" />
      </Field>
      <input
        ref={fileRef}
        aria-label="Upload a CSV of USNs"
        type="file"
        accept=".csv,text/csv,text/plain"
        onChange={async (e) => setCsv((await e.target.files?.[0]?.text()) ?? "")}
        className="block w-full text-sm file:mr-3 file:min-h-10 file:rounded-[4px] file:border file:border-line-strong file:bg-surface file:px-4 file:font-semibold"
      />
      <Button type="submit" disabled={pending || (!pasteText.trim() && !csvText.trim())}>
        {pending ? "Adding" : "Add to the list"}
      </Button>
    </form>
  );
}

export function RemoveUsnButton({ id, usn, hasSubmissions }: { id: string; usn: string; hasSubmissions: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [ask, setAsk] = useState(false);
  const [err, setErr] = useState("");
  if (!ask) {
    return (
      <button type="button" className="font-ui min-h-10 px-2 text-xs font-semibold text-[#a4262c] underline" onClick={() => setAsk(true)} aria-label={`Remove ${usn} from the list`}>
        Remove
      </button>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-xs">
      <span>{hasSubmissions ? "Their uploads are kept." : "Remove?"}</span>
      <button
        type="button"
        disabled={pending}
        className="font-ui min-h-10 px-2 font-semibold text-[#a4262c] underline"
        onClick={() =>
          start(async () => {
            const res = await removeUsnAction({ id, usn });
            if (res.error) setErr(res.error);
            else router.refresh();
          })
        }
      >
        Yes, remove
      </button>
      <button type="button" className="font-ui min-h-10 px-2 font-semibold underline" onClick={() => setAsk(false)}>
        Cancel
      </button>
      {err && <span role="alert" className="text-[#a4262c]">{err}</span>}
    </span>
  );
}

export function QuestionFilesManager({ id, files, canEdit }: { id: string; files: { id: string; name: string }[]; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "error" | "ok"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setBusy(true);
    setMsg(null);
    const failures: string[] = [];
    for (const f of Array.from(list)) {
      const body = new FormData();
      body.set("requestId", id);
      body.set("file", f);
      try {
        const res = await fetch("/api/uploads/question", { method: "POST", body });
        if (!res.ok) failures.push(`${f.name}: ${((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "could not be uploaded"}`);
      } catch {
        failures.push(`${f.name}: the connection dropped`);
      }
    }
    setBusy(false);
    if (input.current) input.current.value = "";
    setMsg(failures.length ? { tone: "error", text: failures.join(" ") } : { tone: "ok", text: "Question file added." });
    router.refresh();
  }

  return (
    <div className="space-y-3">
      {files.length === 0 && <p className="text-sm text-muted">No question files.</p>}
      <ul className="space-y-2">
        {files.map((f) => (
          <li key={f.id} className="flex items-center justify-between gap-3 rounded-[4px] bg-paper-2 px-3 py-2 text-sm">
            <a className="min-w-0 truncate font-semibold text-sky underline" href={`/files/submission/${f.id}`}>
              {f.name}
            </a>
            {canEdit && (
              <button
                type="button"
                disabled={pending}
                className="font-ui min-h-10 shrink-0 px-2 text-xs font-semibold text-[#a4262c] underline"
                onClick={() =>
                  start(async () => {
                    const res = await removeQuestionFileAction({ id, mediaId: f.id });
                    setMsg(res.error ? { tone: "error", text: res.error } : { tone: "ok", text: res.message ?? "Removed." });
                    router.refresh();
                  })
                }
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {canEdit && files.length < QUESTION_MAX_FILES && (
        <div>
          <label htmlFor="add-q" className="font-ui mb-1 block text-sm font-semibold text-ink">
            Add a question file
          </label>
          <input
            id="add-q"
            ref={input}
            type="file"
            disabled={busy}
            accept={QUESTION_TYPES.map((t) => `.${t}`).join(",")}
            onChange={(e) => upload(e.target.files)}
            className="block w-full text-sm file:mr-3 file:min-h-10 file:rounded-[4px] file:border file:border-line-strong file:bg-surface file:px-4 file:font-semibold"
          />
          <p className="mt-1 text-sm text-muted">
            {QUESTION_TYPES.join(", ").toUpperCase()}, up to {QUESTION_MAX_MB} MB. {busy ? "Uploading." : ""}
          </p>
        </div>
      )}
    </div>
  );
}
