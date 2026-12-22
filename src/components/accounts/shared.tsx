import Link from "next/link";
import { Alert } from "@/components/ui";
import { listDepartments } from "@/lib/accounts/queries";
import { DepartmentSwitcher } from "./forms";

/** Message passed back from a file-upload form post (?tone=ok|error&notice=...). Text is rendered as plain text. */
export function QueryNotice({ tone, notice }: { tone?: string; notice?: string }) {
  if (!notice) return null;
  return (
    <Alert tone={tone === "error" ? "error" : "ok"} className="mb-4">
      {notice.slice(0, 300)}
    </Alert>
  );
}

export const firstParam = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Small count tile used on the home pages. */
export function StatCard({ label, value, href, hint, tone }: { label: string; value: string | number; href?: string; hint?: string; tone?: "warn" | "bad" | "ok" }) {
  const body = (
    <div className={`h-full rounded-[6px] border bg-surface p-4 ${tone === "bad" ? "border-[#a4262c]" : tone === "warn" ? "border-orange" : "border-line"} ${href ? "hover:bg-paper-2" : ""}`}>
      <p className="font-ui text-sm font-semibold text-muted">{label}</p>
      <p className="font-display mt-1 text-3xl font-bold text-ink">{value}</p>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  );
  return href ? (
    <Link href={href} className="block h-full">
      {body}
    </Link>
  ) : (
    body
  );
}

const SECTIONS = [
  { key: "resources", label: "Syllabus and copies" },
  { key: "subjects", label: "Subjects" },
  { key: "staff", label: "Staff logins" },
] as const;

/** Header of the librarian's per-department pages: department selector and the three sub-pages. */
export async function DepartmentTabs({ deptId, active }: { deptId: string; active: (typeof SECTIONS)[number]["key"] }) {
  const departments = await listDepartments({ includeArchived: true });
  return (
    <div className="mb-6 space-y-3">
      <DepartmentSwitcher departments={departments} currentId={deptId} section={active} />
      <nav aria-label="Department sections" className="flex flex-wrap gap-2">
        {SECTIONS.map((s) => (
          <Link
            key={s.key}
            href={`/dashboard/librarian/departments/${deptId}/${s.key}`}
            aria-current={s.key === active ? "page" : undefined}
            className={`font-ui min-h-10 rounded-[4px] border px-3 py-2 text-sm font-semibold ${s.key === active ? "border-rose bg-rose text-on-rose" : "border-line-strong bg-surface text-ink hover:bg-paper-2"}`}
          >
            {s.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
