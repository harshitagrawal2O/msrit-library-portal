/** Who may read a course pack, as one pure decision so the public pages and the file route can never disagree. */
export type PackVisibility = "public" | "campus" | "hidden";
export type ViewerFacts = {
  /** Signed-in librarian, super admin, HOD of the department, or staff assigned to the subject in that year. */
  privileged: boolean;
  signedIn: boolean;
  onCampusNetwork: boolean;
};
export type Decision = "allow" | "campus_denied" | "hidden";

export function packDecision(visibility: PackVisibility, v: ViewerFacts): Decision {
  if (v.privileged) return "allow";
  if (visibility === "public") return "allow";
  if (visibility === "campus") return v.signedIn || v.onCampusNetwork ? "allow" : "campus_denied";
  return "hidden";
}

/** Can this viewer see one item (a hidden item is for the people who manage the pack only)? */
export function itemDecision(visibility: PackVisibility, itemVisible: boolean, v: ViewerFacts): Decision {
  if (v.privileged) return "allow";
  if (!itemVisible) return "hidden";
  return packDecision(visibility, v);
}
