/** Shared by the public form and its server action: the categories and the strict validation of a question. No server-only imports. */
import { z } from "zod";

export const QUESTION_CATEGORIES = [
  "Reference help",
  "Literature search or research support",
  "Books and the catalogue",
  "E-resources and remote access",
  "Membership and borrowing",
  "Question papers and course packs",
  "Something else",
] as const;

const noBreaks = (v: string) => !/[\r\n\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);

export const questionSchema = z.object({
  name: z.string().trim().min(2, "Enter your name.").max(100, "Your name is too long.").refine(noBreaks, "Your name has characters that are not allowed."),
  email: z
    .string()
    .trim()
    .max(200, "That email address is too long.")
    .regex(/^[^\s@<>",;:]+@[^\s@<>",;:]+\.[^\s@<>",;:]{2,}$/, "That email address does not look right."),
  category: z.enum(QUESTION_CATEGORIES, { message: "Choose what your question is about." }),
  question: z.string().trim().min(10, "Write at least a sentence so the librarian can help.").max(2000, "Keep the question under 2000 characters."),
});
export type QuestionInput = z.infer<typeof questionSchema>;

export type AskState = {
  status: "idle" | "ok" | "error";
  message?: string;
  fieldErrors?: Partial<Record<keyof QuestionInput, string>>;
  values?: Partial<Record<keyof QuestionInput, string>>;
};
