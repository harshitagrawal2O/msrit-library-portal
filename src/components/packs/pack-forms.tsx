"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui";
import { VISIBILITY_HELP, VISIBILITY_LABEL } from "@/lib/packs/constants";
import { createPackAction, deletePackAction, setArchivedAction, staffCreatePackAction, updatePackAction } from "@/lib/packs/actions";
import type { ActionState } from "@/lib/packs/types";

const Msg = ({ s }: { s: ActionState }) => (s?.error ? <Alert tone="error">{s.error}</Alert> : s?.ok ? <Alert tone="ok">{s.ok}</Alert> : null);

const visibilityOptions = (["public", "campus", "hidden"] as const).map((v) => (
  <option key={v} value={v}>
    {VISIBILITY_LABEL[v]}
  </option>
));

/** Librarian: create the pack for a subject and year. */
export function CreatePackForm({ subjects, years, defaultYear }: { subjects: { id: string; label: string }[]; years: string[]; defaultYear: string }) {
  const [state, action, pending] = useActionState(createPackAction, undefined);
  const [visibility, setVisibility] = useState<"public" | "campus" | "hidden">("campus");
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Msg s={state} />
      </div>
      <div className="sm:col-span-2">
        <Field label="Subject" htmlFor="cp-subject" hint="A department's subject list is kept by its head of department.">
          <Select id="cp-subject" name="subjectId" required defaultValue="">
            <option value="" disabled>
              Choose a subject
            </option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Academic year" htmlFor="cp-year" hint="There is one pack per subject per year.">
        <Select id="cp-year" name="academicYear" defaultValue={defaultYear}>
          {years.map((y) => (
            <option key={y}>{y}</option>
          ))}
        </Select>
      </Field>
      <Field label="Who can open the files" htmlFor="cp-vis" hint={VISIBILITY_HELP[visibility]}>
        <Select id="cp-vis" name="visibility" value={visibility} onChange={(e) => setVisibility(e.target.value as typeof visibility)}>
          {visibilityOptions}
        </Select>
      </Field>
      <div className="sm:col-span-2">
        <Field label="Title (optional)" htmlFor="cp-title" hint="Leave empty to use the subject name.">
          <Input id="cp-title" name="title" maxLength={200} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Creating" : "Create course pack"}
        </Button>
      </div>
    </form>
  );
}

/** Staff: create the empty pack for one of their own subjects. */
export function StaffCreatePackButton({ subjectId, subjectName }: { subjectId: string; subjectName: string }) {
  const [state, action, pending] = useActionState(staffCreatePackAction, undefined);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="subjectId" value={subjectId} />
      <Msg s={state} />
      <Button type="submit" disabled={pending} aria-label={`Start the course pack for ${subjectName}`}>
        {pending ? "Creating" : "Start the course pack"}
      </Button>
    </form>
  );
}

/** Librarian: title, description, visibility. Archived packs only show the restore button. */
export function PackSettingsForm({
  pack,
}: {
  pack: { id: string; title: string; description: string; visibility: "public" | "campus" | "hidden"; archived: boolean; academicYear: string };
}) {
  const [state, action, pending] = useActionState(updatePackAction, undefined);
  const [visibility, setVisibility] = useState(pack.visibility);
  const [msg, setMsg] = useState<ActionState>();
  const [busy, startTransition] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const router = useRouter();

  const toggleArchive = (archived: boolean) =>
    startTransition(async () => {
      setMsg(await setArchivedAction(pack.id, archived));
      router.refresh();
    });

  return (
    <div className="space-y-5">
      {pack.archived ? (
        <Alert tone="warn">
          This pack is archived for {pack.academicYear}. Files and settings are read only. Readers can still open the files.
        </Alert>
      ) : (
        <form action={action} className="grid gap-4">
          <input type="hidden" name="packId" value={pack.id} />
          <Msg s={state} />
          <Field label="Title" htmlFor="ps-title">
            <Input id="ps-title" name="title" defaultValue={pack.title} maxLength={200} required />
          </Field>
          <Field label="Description" htmlFor="ps-desc" hint="Shown on the public page: what the pack covers.">
            <Textarea id="ps-desc" name="description" defaultValue={pack.description} maxLength={2000} />
          </Field>
          <Field label="Who can open the files" htmlFor="ps-vis" hint={VISIBILITY_HELP[visibility]}>
            <Select id="ps-vis" name="visibility" value={visibility} onChange={(e) => setVisibility(e.target.value as typeof visibility)}>
              {visibilityOptions}
            </Select>
          </Field>
          <div>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving" : "Save settings"}
            </Button>
          </div>
        </form>
      )}

      <div className="space-y-3 border-t border-line pt-4">
        <Msg s={msg} />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" disabled={busy} onClick={() => toggleArchive(!pack.archived)}>
            {pack.archived ? "Restore this pack for editing" : "Archive this pack (read only)"}
          </Button>
          {!pack.archived &&
            (confirmDelete ? (
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-ink">Remove the whole pack?</span>
                <Button
                  type="button"
                  variant="danger"
                  disabled={busy}
                  onClick={() =>
                    startTransition(async () => {
                      const res = await deletePackAction(pack.id);
                      if (res?.error) setMsg(res);
                    })
                  }
                >
                  Yes, remove it
                </Button>
                <Button type="button" variant="ghost" onClick={() => setConfirmDelete(false)}>
                  Keep it
                </Button>
              </span>
            ) : (
              <Button type="button" variant="ghost" className="text-[#a4262c]" onClick={() => setConfirmDelete(true)}>
                Remove this pack
              </Button>
            ))}
        </div>
        <p className="text-sm text-muted">Removed packs disappear from every list. The files stay on the server.</p>
      </div>
    </div>
  );
}
