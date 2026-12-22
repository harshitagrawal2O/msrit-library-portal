"use client";

import { useActionState } from "react";
import { Plus } from "lucide-react";
import { Alert, Button, Field, Input, Select } from "@/components/ui";
import { createPageAction, type CreatePageState } from "@/lib/cms/actions";

export function CreatePageForm({ departments, fixedDepartment }: { departments: { id: string; name: string }[]; fixedDepartment?: string }) {
  const [state, action, pending] = useActionState<CreatePageState, FormData>(createPageAction, undefined);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_14rem_auto] lg:items-start">
      <Field label="Page title" htmlFor="np-title">
        <Input id="np-title" name="title" required maxLength={120} placeholder="For example: Question papers" />
      </Field>
      <Field label="Web address (optional)" htmlFor="np-slug" hint="Leave empty to use the title.">
        <Input id="np-slug" name="slug" maxLength={60} placeholder="question-papers" />
      </Field>
      {fixedDepartment ? (
        <Field label="Department">
          <p className="flex min-h-10 items-center rounded-[4px] border border-line bg-paper-2 px-3 text-sm text-ink">{fixedDepartment}</p>
        </Field>
      ) : (
        <Field label="Where" htmlFor="np-dept">
          <Select id="np-dept" name="departmentId" defaultValue="">
            <option value="">Main library site</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Button type="submit" disabled={pending} className="sm:col-span-2 lg:col-span-1 lg:mt-[1.65rem]">
        <Plus aria-hidden className="size-4" />
        {pending ? "Creating..." : "Create page"}
      </Button>
      {state?.error && (
        <div className="sm:col-span-2 lg:col-span-4">
          <Alert tone="error">{state.error}</Alert>
        </div>
      )}
    </form>
  );
}
