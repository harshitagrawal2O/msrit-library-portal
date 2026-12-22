"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button, Select } from "@/components/ui";

/** A normal multipart form post to a route handler (file uploads). The button locks after the click so a big file is not sent twice. */
export function PostForm({ action, children, className, submitLabel, busyLabel = "Uploading, please wait" }: { action: string; children: ReactNode; className?: string; submitLabel: string; busyLabel?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <form method="post" action={action} encType="multipart/form-data" className={className} onSubmit={() => setBusy(true)}>
      {children}
      <Button type="submit" disabled={busy}>
        {busy ? busyLabel : submitLabel}
      </Button>
    </form>
  );
}

/** Jump to another department while keeping the same sub-page (librarian pages). */
export function DepartmentSwitcher({ departments, currentId, section }: { departments: { id: string; name: string; code: string }[]; currentId: string; section: string }) {
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor="dept-switch" className="font-ui text-sm font-semibold text-ink">
        Department
      </label>
      <Select id="dept-switch" value={currentId} className="w-auto min-w-56" onChange={(e) => router.push(`/dashboard/librarian/departments/${e.target.value}/${section}`)}>
        {departments.map((d) => (
          <option key={d.id} value={d.id}>
            {d.code} - {d.name}
          </option>
        ))}
      </Select>
    </div>
  );
}

/** Closed-by-default block for a secondary form (edit details, replace a file). */
export function Disclosure({ summary, children, ...rest }: { summary: string; children: ReactNode } & Omit<ComponentProps<"details">, "children">) {
  return (
    <details {...rest} className="group rounded-[4px] border border-line bg-paper">
      <summary className="font-ui cursor-pointer select-none px-3 py-2.5 text-sm font-semibold text-ink">{summary}</summary>
      <div className="border-t border-line p-3">{children}</div>
    </details>
  );
}
