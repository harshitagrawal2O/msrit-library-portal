import { requireRole } from "@/lib/auth/guards";

/** super_admin is a superset of librarian, so both may enter. */
export default async function LibrarianLayout({ children }: { children: React.ReactNode }) {
  await requireRole(["librarian", "super_admin"]);
  return children;
}
