import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { getKeyStatus } from "@/lib/sathne/key";

/** Shown on the librarian and admin home pages when the Sathne key is due (7+ days) or overdue (more than 10 days). */
export async function KeyRotationBanner() {
  const s = await getKeyStatus();
  if (s.state !== "due" && s.state !== "overdue") return null;
  const overdue = s.state === "overdue";
  return (
    <div role="status" className={`mb-6 flex flex-wrap items-center gap-3 rounded-[6px] border px-4 py-3 text-sm text-ink ${overdue ? "border-[#a4262c] bg-[#fbe9ea]" : "border-orange bg-[#fdf0e3]"}`}>
      <AlertTriangle aria-hidden className={`size-5 shrink-0 ${overdue ? "text-[#a4262c]" : "text-orange"}`} />
      <span className="min-w-0 flex-1">
        {overdue ? "The Sathne assistant key is overdue for replacement" : "The Sathne assistant key is due for replacement"} ({s.daysSince} days old).
      </span>
      <Link href="/dashboard/librarian/sathne" className="font-ui font-semibold text-rose underline">
        Replace the key
      </Link>
    </div>
  );
}
