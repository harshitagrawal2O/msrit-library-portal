import Link from "next/link";
import clsx from "clsx";
import type { ComponentProps, ReactNode } from "react";

/**
 * Small UI kit in the current library design (indigo band, plum accents, Georgia headings, Montserrat UI).
 * Rules from the client: squarer corners (max 6px), no pills, no glows, no gradient text, no eyebrow labels.
 * Server-component safe: nothing here uses hooks.
 */

export const btn = {
  base: "font-ui inline-flex min-h-10 items-center justify-center gap-2 rounded-[4px] border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50",
  primary: "border-rose bg-rose text-on-rose hover:bg-rose-2 hover:border-rose-2",
  secondary: "border-line-strong bg-surface text-ink hover:bg-paper-2",
  danger: "border-[#a4262c] bg-[#a4262c] text-white hover:bg-[#8a1f24]",
  ghost: "border-transparent bg-transparent text-ink hover:bg-paper-2",
};

type Variant = "primary" | "secondary" | "danger" | "ghost";
export const buttonClass = (variant: Variant = "primary", extra?: string) => clsx(btn.base, btn[variant], extra);

export function Button({ variant = "primary", className, ...props }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button {...props} className={buttonClass(variant, className)} />;
}

export function LinkButton({ variant = "primary", className, ...props }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link {...props} className={buttonClass(variant, className)} />;
}

export const inputClass =
  "w-full rounded-[4px] border border-line-strong bg-surface px-3 py-2 text-base text-text placeholder:text-muted focus-visible:outline-2 disabled:bg-paper-2";

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: string; error?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="font-ui block text-sm font-semibold text-ink">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-sm text-muted">{hint}</p>}
      {error && (
        <p role="alert" className="text-sm font-medium text-[#a4262c]">
          {error}
        </p>
      )}
    </div>
  );
}

export function Input(props: ComponentProps<"input">) {
  return <input {...props} className={clsx(inputClass, props.className)} />;
}
export function Select(props: ComponentProps<"select">) {
  return <select {...props} className={clsx(inputClass, props.className)} />;
}
export function Textarea(props: ComponentProps<"textarea">) {
  return <textarea {...props} className={clsx(inputClass, "min-h-28", props.className)} />;
}

export function Card({ className, ...props }: ComponentProps<"section">) {
  return <section {...props} className={clsx("rounded-[6px] border border-line bg-surface p-5", className)} />;
}

export function PageHeading({ title, children, lead }: { title: string; lead?: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-2xl font-bold text-ink md:text-3xl">{title}</h1>
        {lead && <p className="mt-1 max-w-2xl text-muted">{lead}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

const alertTone = {
  info: "border-sky bg-sky-soft text-ink",
  ok: "border-ok bg-ok-soft text-ink",
  warn: "border-orange bg-[#fdf0e3] text-[#5c3a00]",
  error: "border-[#a4262c] bg-[#fbe9ea] text-[#6b1519]",
};
export function Alert({ tone = "info", children, className }: { tone?: keyof typeof alertTone; children: ReactNode; className?: string }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={clsx("rounded-[4px] border-l-4 px-4 py-3 text-sm", alertTone[tone], className)}>
      {children}
    </div>
  );
}

const badgeTone = {
  neutral: "bg-paper-2 text-ink",
  ok: "bg-ok-soft text-[#145c3a]",
  warn: "bg-[#fdf0e3] text-[#7a4300]",
  bad: "bg-[#fbe9ea] text-[#8a1f24]",
  info: "bg-sky-soft text-[#1f4f8a]",
};
/** A square status tag (not a pill). */
export function Tag({ tone = "neutral", children }: { tone?: keyof typeof badgeTone; children: ReactNode }) {
  return <span className={clsx("font-ui inline-block rounded-[3px] px-2 py-0.5 text-xs font-semibold", badgeTone[tone])}>{children}</span>;
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-[6px] border border-dashed border-line-strong bg-surface px-6 py-10 text-center">
      <p className="font-display text-lg font-bold text-ink">{title}</p>
      {children && <div className="mx-auto mt-2 max-w-md text-muted">{children}</div>}
    </div>
  );
}

/** Wrap wide tables so only the table scrolls, never the page. */
export function TableWrap({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-[6px] border border-line bg-surface">
      <table className="w-full min-w-[40rem] border-collapse text-left text-sm [&_td]:border-t [&_td]:border-line [&_td]:px-3 [&_td]:py-2.5 [&_th]:bg-paper-2 [&_th]:px-3 [&_th]:py-2.5 [&_th]:font-ui [&_th]:text-xs [&_th]:font-semibold [&_th]:text-ink">
        {children}
      </table>
    </div>
  );
}

export const fmtDateTime = (d: Date | string | null | undefined) =>
  d ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(d)) : "";
export const fmtDate = (d: Date | string | null | undefined) =>
  d ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" }).format(new Date(d)) : "";
export const fmtBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 1073741824).toFixed(2)} GB`);
