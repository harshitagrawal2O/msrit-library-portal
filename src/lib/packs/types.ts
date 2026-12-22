import type { CoursePackSection } from "@/db/schema";

/** Plain, serialisable shapes passed from server pages to client components. */
export type PreviousFile = { mediaFileId: string; replacedAt: string; replacedBy?: string | null; name?: string | null };

export type ItemView = {
  id: string;
  section: CoursePackSection;
  title: string;
  order: number;
  visible: boolean;
  unit: string | null;
  fileType: string | null;
  source: "librarian" | "staff" | "submission";
  showUsn: boolean;
  usn: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string;
  uploadedAt: string;
  addedBy: string;
  previous: PreviousFile[];
};

export type ActionState = { ok?: string; error?: string } | undefined;
