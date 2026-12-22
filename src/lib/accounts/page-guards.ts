import "server-only";
import { forbidden, notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/guards";
import { getDepartment } from "./queries";

/** The signed-in HOD and their own department. A HOD without a department, or whose department is gone, gets a 403. */
export async function requireHod() {
  const actor = await requireRole(["hod"]);
  const deptId = actor.departmentIds[0];
  if (!deptId) forbidden();
  const dept = await getDepartment(deptId);
  if (!dept) forbidden();
  return { actor, dept };
}

/** Librarian or super admin, and the department named in the URL (404 when it does not exist). */
export async function requireLibrarianDept(id: string) {
  const actor = await requireRole(["librarian", "super_admin"]);
  const dept = await getDepartment(id);
  if (!dept) notFound();
  return { actor, dept };
}
