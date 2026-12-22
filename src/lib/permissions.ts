/**
 * The permission matrix from the PRD as pure functions. The server must call these in every action and route
 * handler; hiding a button is never enough. "Own dept" = the department(s) the account belongs to; "own" = created by that user.
 *
 * Decision (see docs/PRD_GAPS.md): super_admin is a superset of librarian, because the PRD gives it "whole system" scope
 * and has no separate matrix column. Create the day-to-day librarian account and use super_admin only for setup.
 */
import type { Role } from "@/db/schema";

export type Actor = {
  id: string;
  name: string;
  role: Role;
  /** HOD: [their department]. Staff: every active membership. Librarian / super admin: empty (they see all). */
  departmentIds: string[];
};

export const isLibrarian = (a: Actor) => a.role === "librarian" || a.role === "super_admin";
export const isSuperAdmin = (a: Actor) => a.role === "super_admin";
export const inDept = (a: Actor, departmentId: string | null | undefined) =>
  !!departmentId && a.departmentIds.includes(departmentId);

export const can = {
  /** Site pages, menu, header, footer, settings. */
  editSite: (a: Actor) => isLibrarian(a),
  /** deptId null = a site page. */
  editPage: (a: Actor, deptId: string | null) => (deptId === null ? isLibrarian(a) : isLibrarian(a) || (a.role === "hod" && inDept(a, deptId))),
  manageDepartments: (a: Actor) => isLibrarian(a),
  manageHodAccess: (a: Actor) => isLibrarian(a),
  manageUsers: (a: Actor) => isSuperAdmin(a),
  /** Create, disable, reset staff accounts and assign subjects. */
  manageStaff: (a: Actor, deptId: string) => isLibrarian(a) || (a.role === "hod" && inDept(a, deptId)),
  /** Syllabus and copies (resources). */
  manageResources: (a: Actor, deptId: string) => isLibrarian(a) || (a.role === "hod" && inDept(a, deptId)),
  /** Subject catalogue of a department (gap in the PRD: someone must create subjects). */
  manageSubjects: (a: Actor, deptId: string) => isLibrarian(a) || (a.role === "hod" && inDept(a, deptId)),
  /** Create, edit, remove course packs and restructure them. */
  manageCoursePacks: (a: Actor) => isLibrarian(a),
  /** See a pack in the dashboard: librarian all, HOD own dept (read-only), staff own subjects. */
  viewCoursePack: (a: Actor, deptId: string, subjectAssigned: boolean) =>
    isLibrarian(a) || (a.role === "hod" && inDept(a, deptId)) || (a.role === "staff" && subjectAssigned),
  /** Upload study material: librarian into any pack, staff only into their own subjects. */
  uploadMaterial: (a: Actor, subjectAssigned: boolean) => isLibrarian(a) || (a.role === "staff" && subjectAssigned),
  /** Only staff create requests, only for their own subjects. */
  createRequest: (a: Actor, subjectAssigned: boolean) => a.role === "staff" && subjectAssigned,
  /** View / download submissions. */
  viewRequest: (a: Actor, req: { staffId: string; status: "open" | "closed" }, deptId: string) => {
    if (a.role === "staff") return req.staffId === a.id;
    if (a.role === "hod") return inDept(a, deptId);
    return isLibrarian(a) && req.status === "closed"; // librarian archive is closed requests only
  },
  /** Staff may only change their own requests. */
  editRequest: (a: Actor, req: { staffId: string }) => a.role === "staff" && req.staffId === a.id,
  addSubmissionsToPack: (a: Actor) => isLibrarian(a),
  viewAudit: (a: Actor) => true, // scope is applied by auditScope() below
  manageStorage: (a: Actor) => isLibrarian(a),
  manageHodRequests: (a: Actor) => isLibrarian(a),
  createHodRequest: (a: Actor, deptId: string) => a.role === "hod" && inDept(a, deptId),
};

/** Which audit rows an actor may read. */
export function auditScope(a: Actor): { kind: "all" } | { kind: "dept"; departmentIds: string[] } | { kind: "own"; userId: string } {
  if (isLibrarian(a)) return { kind: "all" };
  if (a.role === "hod") return { kind: "dept", departmentIds: a.departmentIds };
  return { kind: "own", userId: a.id };
}

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: "Super admin",
  librarian: "Librarian",
  hod: "Head of department",
  staff: "Staff",
};

/** Where each role lands after login (AUTH-3). */
export const ROLE_HOME: Record<Role, string> = {
  super_admin: "/dashboard/admin",
  librarian: "/dashboard/librarian",
  hod: "/dashboard/hod",
  staff: "/dashboard/staff",
};
