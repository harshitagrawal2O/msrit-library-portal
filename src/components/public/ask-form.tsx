"use client";

import { useActionState, type ReactNode } from "react";
import { askLibrarianAction } from "@/lib/ask-actions";
import { QUESTION_CATEGORIES, type AskState, type QuestionInput } from "@/lib/ask-librarian";

const idle: AskState = { status: "idle" };
const input = "w-full rounded-[4px] border border-line-strong bg-surface px-3 py-2 text-base text-text focus-visible:outline-2";

/** The public question form: a plain server-action form with a honeypot field and per-field error messages. */
export function AskForm() {
  const [state, action, pending] = useActionState(askLibrarianAction, idle);
  const err = state.fieldErrors ?? {};
  const v = state.values ?? {};
  if (state.status === "ok") {
    return (
      <div role="status" className="rounded-[6px] border border-line border-l-4 border-l-[#2f7d4f] bg-surface p-5">
        <p className="font-display text-xl font-bold text-ink">Question sent</p>
        <p className="mt-1 text-text">{state.message}</p>
      </div>
    );
  }
  const field = (name: keyof QuestionInput, label: string, children: ReactNode, hint?: string) => (
    <div className="space-y-1.5">
      <label htmlFor={`ask-${name}`} className="font-ui block text-sm font-semibold text-ink">
        {label}
      </label>
      {children}
      {hint && !err[name] && <p className="text-sm text-muted">{hint}</p>}
      {err[name] && (
        <p id={`ask-${name}-err`} role="alert" className="text-sm font-medium text-[#a4262c]">
          {err[name]}
        </p>
      )}
    </div>
  );
  const a11y = (name: keyof QuestionInput) => ({ id: `ask-${name}`, name, "aria-invalid": err[name] ? true : undefined, "aria-describedby": err[name] ? `ask-${name}-err` : undefined });
  return (
    <form action={action} className="space-y-4" noValidate>
      {state.status === "error" && state.message && (
        <p role="alert" className="rounded-[4px] border-l-4 border-[#a4262c] bg-surface px-4 py-3 text-sm text-ink">
          {state.message}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {field("name", "Your name", <input {...a11y("name")} className={input} defaultValue={v.name} maxLength={100} autoComplete="name" required />)}
        {field("email", "Your email", <input {...a11y("email")} className={input} type="email" defaultValue={v.email} maxLength={200} autoComplete="email" required />, "The librarian replies to this address.")}
      </div>
      {field(
        "category",
        "What is it about?",
        <select {...a11y("category")} className={input} defaultValue={v.category ?? ""} required>
          <option value="" disabled>
            Choose one
          </option>
          {QUESTION_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>,
      )}
      {field("question", "Your question", <textarea {...a11y("question")} className={`${input} min-h-36`} defaultValue={v.question} maxLength={2000} rows={6} required />, "Up to 2000 characters. Do not include passwords.")}
      {/* Honeypot: hidden from people and from screen readers; bots tend to fill every field. */}
      <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
        <label>
          Leave this field empty
          <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>
      <button type="submit" disabled={pending} className="font-ui inline-flex min-h-11 items-center rounded-[4px] bg-rose px-5 text-sm font-semibold text-on-rose disabled:opacity-60">
        {pending ? "Sending..." : "Send question"}
      </button>
    </form>
  );
}
