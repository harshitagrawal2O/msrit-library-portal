"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Alert, Button, Card, Field, Input, Select, Textarea, buttonClass } from "@/components/ui";
import { createRequestAction, type ActionResult } from "@/lib/classroom/actions";
import { HARD_MAX_FILES, HARD_MAX_MB, QUESTION_MAX_FILES, QUESTION_MAX_MB, QUESTION_TYPES, SELECTABLE_TYPES } from "@/lib/classroom/config";

type Subject = { id: string; name: string; code: string; semester: number };
type Earlier = { id: string; title: string; subjectId: string; enrolled: number };

const extOf = (n: string) => (n.includes(".") ? n.split(".").pop()!.toLowerCase() : "");

function Heading({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <h2 className="font-display mb-3 flex items-center gap-3 text-lg font-bold text-ink">
      <span className="font-ui flex size-7 shrink-0 items-center justify-center rounded-[4px] bg-ink text-sm text-on-ink" aria-hidden>
        {n}
      </span>
      {children}
    </h2>
  );
}

export function RequestWizard({
  subjects,
  earlier,
  defaults,
}: {
  subjects: Subject[];
  earlier: Earlier[];
  defaults: { maxMb: number; maxFiles: number; allowedTypes: string[]; due: string };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [questionText, setQuestionText] = useState("");
  const [dueAt, setDueAt] = useState(defaults.due);
  const [latePolicy, setLatePolicy] = useState<"block" | "accept_late">("block");
  const [types, setTypes] = useState<string[]>(defaults.allowedTypes);
  const [maxSizeMb, setMaxSizeMb] = useState(String(defaults.maxMb));
  const [maxFiles, setMaxFiles] = useState(String(defaults.maxFiles));
  const [pasteText, setPasteText] = useState("");
  const [csvText, setCsvText] = useState("");
  const [csvName, setCsvName] = useState("");
  const [copyFrom, setCopyFrom] = useState("");
  const [qFiles, setQFiles] = useState<File[]>([]);
  const [qProblem, setQProblem] = useState("");
  const [result, setResult] = useState<ActionResult | null>(null);
  const [done, setDone] = useState<{ id: string; failures: string[] } | null>(null);
  const csvRef = useRef<HTMLInputElement>(null);

  const earlierForSubject = earlier.filter((e) => e.subjectId === subjectId);
  const fe = result?.fieldErrors ?? {};

  function addQuestionFiles(list: FileList | null) {
    if (!list) return;
    const next = [...qFiles];
    let problem = "";
    for (const f of Array.from(list)) {
      if (next.length >= QUESTION_MAX_FILES) problem = `You can attach up to ${QUESTION_MAX_FILES} question files.`;
      else if (!QUESTION_TYPES.includes(extOf(f.name))) problem = `${f.name}: use ${QUESTION_TYPES.join(", ").toUpperCase()}.`;
      else if (f.size > QUESTION_MAX_MB * 1024 * 1024) problem = `${f.name} is larger than ${QUESTION_MAX_MB} MB.`;
      else if (f.size === 0) problem = `${f.name} is empty.`;
      else next.push(f);
    }
    setQProblem(problem);
    setQFiles(next);
  }

  async function readCsv(file: File | undefined) {
    if (!file) return;
    if (file.size > 1_000_000) {
      setResult({ error: "That CSV is too large. A class list should be well under 1 MB." });
      return;
    }
    setCsvText(await file.text());
    setCsvName(file.name);
  }

  function submit(intent: "check" | "create") {
    setResult(null);
    start(async () => {
      const r = await createRequestAction({
        subjectId,
        title,
        questionText,
        dueAt,
        latePolicy,
        allowedTypes: types,
        maxSizeMb,
        maxFiles,
        pasteText,
        csvText,
        copyFrom: copyFrom || null,
        intent,
      });
      setResult(r);
      if (intent === "create" && r.ok && r.id) {
        const failures: string[] = [];
        for (const f of qFiles) {
          const body = new FormData();
          body.set("requestId", r.id);
          body.set("file", f);
          try {
            const res = await fetch("/api/uploads/question", { method: "POST", body });
            if (!res.ok) failures.push(`${f.name}: ${((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "could not be uploaded"}`);
          } catch {
            failures.push(`${f.name}: the connection dropped`);
          }
        }
        if (failures.length) setDone({ id: r.id, failures });
        else router.push(`/dashboard/staff/requests/${r.id}?created=1`);
      }
    });
  }

  if (done) {
    return (
      <Card className="space-y-3">
        <Alert tone="ok">The request was created.</Alert>
        <Alert tone="warn">
          Some question files could not be attached. You can add them again on the request page.
          <ul className="mt-2 list-disc pl-5">
            {done.failures.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </Alert>
        <Link href={`/dashboard/staff/requests/${done.id}?created=1`} className={buttonClass("primary")}>
          Open the request
        </Link>
      </Card>
    );
  }

  if (!subjects.length) {
    return <Alert tone="warn">You have no subjects assigned for this academic year yet. Ask your HOD to assign one, then come back.</Alert>;
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit("create");
      }}
      className="space-y-6"
      noValidate
    >
      {result?.error && <Alert tone="error">{result.error}</Alert>}

      <Card>
        <Heading n={1}>Subject and title</Heading>
        <div className="space-y-4">
          <Field label="Subject" htmlFor="subject" error={fe.subjectId}>
            <Select id="subject" value={subjectId} onChange={(e) => { setSubjectId(e.target.value); setCopyFrom(""); }}>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} {s.name} (semester {s.semester})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Title" htmlFor="title" hint="For example: Assignment 2, Linked lists." error={fe.title}>
            <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} required />
          </Field>
        </div>
      </Card>

      <Card>
        <Heading n={2}>The question</Heading>
        <div className="space-y-4">
          <Field label="Question or instructions" htmlFor="qtext" hint="Students read this before they upload. You can edit it later while the request is open." error={fe.questionText}>
            <Textarea id="qtext" rows={6} value={questionText} onChange={(e) => setQuestionText(e.target.value)} />
          </Field>
          <Field label={`Question files (optional, up to ${QUESTION_MAX_FILES})`} htmlFor="qfiles" hint={`${QUESTION_TYPES.join(", ").toUpperCase()}, up to ${QUESTION_MAX_MB} MB each.`} error={qProblem || undefined}>
            <input
              id="qfiles"
              type="file"
              multiple
              accept={QUESTION_TYPES.map((t) => `.${t}`).join(",")}
              onChange={(e) => {
                addQuestionFiles(e.target.files);
                e.target.value = "";
              }}
              className="block w-full text-sm file:mr-3 file:min-h-10 file:rounded-[4px] file:border file:border-line-strong file:bg-surface file:px-4 file:font-semibold"
            />
          </Field>
          {qFiles.length > 0 && (
            <ul className="space-y-1 text-sm">
              {qFiles.map((f, i) => (
                <li key={f.name + i} className="flex items-center justify-between gap-3 rounded-[4px] bg-paper-2 px-3 py-2">
                  <span className="min-w-0 truncate">{f.name}</span>
                  <button type="button" className="font-ui shrink-0 text-xs font-semibold text-[#a4262c] underline" onClick={() => setQFiles(qFiles.filter((_, j) => j !== i))}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      <Card>
        <Heading n={3}>Deadline and rules</Heading>
        <div className="space-y-4">
          <Field label="Due date and time (India time)" htmlFor="due" error={fe.dueAt}>
            <Input id="due" type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} required />
          </Field>
          <fieldset className="space-y-2">
            <legend className="font-ui mb-1 text-sm font-semibold text-ink">After the deadline</legend>
            {(
              [
                ["block", "Block new uploads", "The request closes by itself at the deadline."],
                ["accept_late", "Accept late uploads and mark them Late", "The request stays open until you close it."],
              ] as const
            ).map(([v, t, d]) => (
              <label key={v} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-[4px] border border-line px-3 py-2.5 has-[:checked]:border-rose has-[:checked]:bg-rose-soft">
                <input type="radio" name="late" className="mt-1 size-4" checked={latePolicy === v} onChange={() => setLatePolicy(v)} />
                <span>
                  <span className="font-ui block text-sm font-semibold text-ink">{t}</span>
                  <span className="text-sm text-muted">{d}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend className="font-ui mb-1 text-sm font-semibold text-ink">Allowed file types</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {SELECTABLE_TYPES.map((t) => (
                <label key={t.ext} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-[4px] border border-line px-3 text-sm has-[:checked]:border-rose has-[:checked]:bg-rose-soft">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={types.includes(t.ext)}
                    onChange={(e) => setTypes(e.target.checked ? [...types, t.ext] : types.filter((x) => x !== t.ext))}
                  />
                  {t.label}
                </label>
              ))}
            </div>
            {fe.allowedTypes && <p role="alert" className="mt-1 text-sm font-medium text-[#a4262c]">{fe.allowedTypes}</p>}
          </fieldset>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Largest file (MB)" htmlFor="mb" hint={`Up to ${HARD_MAX_MB}.`} error={fe.maxSizeMb}>
              <Input id="mb" type="number" inputMode="numeric" min={1} max={HARD_MAX_MB} value={maxSizeMb} onChange={(e) => setMaxSizeMb(e.target.value)} />
            </Field>
            <Field label="Most files per upload" htmlFor="mf" hint={`Up to ${HARD_MAX_FILES}.`} error={fe.maxFiles}>
              <Input id="mf" type="number" inputMode="numeric" min={1} max={HARD_MAX_FILES} value={maxFiles} onChange={(e) => setMaxFiles(e.target.value)} />
            </Field>
          </div>
        </div>
      </Card>

      <Card>
        <Heading n={4}>Who can submit</Heading>
        <p className="mb-4 text-sm text-muted">Only the USNs you list here can upload. Use any of the three ways below; they are combined and duplicates are merged.</p>
        <div className="space-y-4">
          <Field label="Paste USNs" htmlFor="paste" hint="One per line, or separated by commas." error={fe.usns}>
            <Textarea id="paste" rows={5} value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder={"1MS23CI001\n1MS23CI002"} spellCheck={false} className="font-mono text-sm" />
          </Field>
          <Field label="Or upload a CSV" htmlFor="csv" hint="One USN per row. A first row with column titles is skipped, and other columns (such as names) are ignored.">
            <input
              id="csv"
              ref={csvRef}
              type="file"
              accept=".csv,text/csv,text/plain"
              onChange={(e) => readCsv(e.target.files?.[0])}
              className="block w-full text-sm file:mr-3 file:min-h-10 file:rounded-[4px] file:border file:border-line-strong file:bg-surface file:px-4 file:font-semibold"
            />
          </Field>
          {csvName && (
            <p className="text-sm">
              Loaded <strong>{csvName}</strong>.{" "}
              <button
                type="button"
                className="underline"
                onClick={() => {
                  setCsvText("");
                  setCsvName("");
                  if (csvRef.current) csvRef.current.value = "";
                }}
              >
                Remove
              </button>
            </p>
          )}
          {earlierForSubject.length > 0 && (
            <Field label="Or copy the list from an earlier request of this subject" htmlFor="copy">
              <Select id="copy" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
                <option value="">Do not copy</option>
                {earlierForSubject.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.title} ({e.enrolled} USNs)
                  </option>
                ))}
              </Select>
            </Field>
          )}

          {result?.report && (
            <div className="space-y-2" aria-live="polite">
              {result.ok && result.message && !result.id && <Alert tone="ok">{result.message}</Alert>}
              {result.report.invalid.length > 0 && (
                <Alert tone="error">
                  Not a valid USN ({result.report.invalid.length}). Fix or delete these in the box above:
                  <p className="mt-1 break-words font-mono text-xs">{result.report.invalid.join("  ")}</p>
                </Alert>
              )}
              {result.report.duplicates.length > 0 && (
                <Alert tone="warn">
                  Listed more than once and merged into one ({result.report.duplicates.length}):
                  <p className="mt-1 break-words font-mono text-xs">{result.report.duplicates.join("  ")}</p>
                </Alert>
              )}
              {result.report.skippedHeader && <Alert tone="info">Skipped the title row of the CSV: {result.report.skippedHeader}</Alert>}
            </div>
          )}
        </div>
      </Card>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Working" : "Create request"}
        </Button>
        <Button type="button" variant="secondary" disabled={pending} onClick={() => submit("check")}>
          Check the USN list
        </Button>
        <Link href="/dashboard/staff/requests" className={buttonClass("ghost")}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
