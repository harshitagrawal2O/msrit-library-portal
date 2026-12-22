import type { CoursePackSection } from "@/db/schema";

/** Client-safe labels. Nothing here imports server code. */
export const SECTION_LABEL: Record<CoursePackSection, string> = {
  notes: "Notes",
  ppt: "Slides (PPT)",
  question_papers: "Question papers",
  assignments: "Assignments",
  model_answers: "Model answers",
  sample_answers: "Sample answers",
};
export const SECTION_HELP: Record<CoursePackSection, string> = {
  notes: "Lecture notes and reading material.",
  ppt: "Presentations and slide decks.",
  question_papers: "Past papers and question banks.",
  assignments: "Assignments and practice sheets.",
  model_answers: "Answer keys and solved papers.",
  sample_answers: "Student work the librarian chose to share.",
};
/** Sections staff can upload into. Sample answers come from student submissions, added by the librarian. */
export const STAFF_SECTIONS: CoursePackSection[] = ["notes", "ppt", "question_papers", "assignments", "model_answers"];
export const DEFAULT_FILE_TYPE: Record<CoursePackSection, string> = {
  notes: "notes",
  ppt: "slides",
  question_papers: "question_bank",
  assignments: "assignment",
  model_answers: "answer_key",
  sample_answers: "student_work",
};
export const FILE_TYPES: { value: string; label: string }[] = [
  { value: "notes", label: "Lecture notes" },
  { value: "slides", label: "Slides" },
  { value: "assignment", label: "Assignment" },
  { value: "question_bank", label: "Question bank" },
  { value: "answer_key", label: "Answer key" },
  { value: "lab", label: "Lab manual" },
  { value: "video", label: "Video" },
  { value: "student_work", label: "Student work" },
  { value: "other", label: "Other" },
];
export const fileTypeLabel = (v: string | null | undefined) => FILE_TYPES.find((t) => t.value === v)?.label ?? "";
export const UNITS = ["Unit 1", "Unit 2", "Unit 3", "Unit 4", "Unit 5", "All units"] as const;

export const VISIBILITY_LABEL = { public: "Public", campus: "Campus network or signed in", hidden: "Hidden" } as const;
export const VISIBILITY_HELP = {
  public: "Anyone can see and download the files.",
  campus: "Only people on the college network, or signed in, can open the files.",
  hidden: "Only the library, the department head and the subject staff can see it.",
} as const;

export const YEAR_RE = /^(\d{4})-(\d{2})$/;
export function validYearLabel(y: string): boolean {
  const m = YEAR_RE.exec(y);
  return !!m && (Number(m[1]) + 1) % 100 === Number(m[2]);
}

/** "2026-27" shifted by n years: -1 gives "2025-26". */
export function shiftYear(y: string, n: number): string {
  const start = Number(y.slice(0, 4)) + n;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}
