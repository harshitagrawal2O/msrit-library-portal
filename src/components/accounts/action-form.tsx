"use client";

import { createContext, startTransition, useActionState, useContext, useRef, useState, type ReactNode } from "react";
import { Alert, Button } from "@/components/ui";
import type { ActionResult } from "@/lib/accounts/result";

type Ctx = { push: (r: ActionResult) => void; outer: Ctx | null };
const ScopeCtx = createContext<Ctx | null>(null);
const PendingCtx = createContext(false);

/** One message area for a group of forms (a page section or one list row). It stays mounted when the data behind it refreshes. */
export function NoticeScope({ children, className }: { children: ReactNode; className?: string }) {
  const outer = useContext(ScopeCtx);
  const [state, setState] = useState<ActionResult>();
  const ref = useRef<HTMLDivElement>(null);
  const push = (r: ActionResult) => {
    setState(r);
    if (r) requestAnimationFrame(() => ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };
  return (
    <ScopeCtx.Provider value={{ push, outer }}>
      <div className={className}>
        <div ref={ref} aria-live="polite" className="scroll-mt-4">
          {state && <Notice state={state} onClose={() => setState(undefined)} />}
        </div>
        {children}
      </div>
    </ScopeCtx.Provider>
  );
}

export function Notice({ state, onClose }: { state: ActionResult; onClose?: () => void }) {
  const [copied, setCopied] = useState(false);
  if (!state || (!state.error && !state.ok && !state.link)) return null;
  return (
    <div className="mb-3 space-y-2">
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && <Alert tone={state.link ? "warn" : "ok"}>{state.ok}</Alert>}
      {state.link && (
        <div className="rounded-[4px] border border-line-strong bg-paper-2 p-3">
          <p className="font-ui text-xs font-semibold text-ink">{state.linkLabel ?? "Link"}</p>
          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
            <input readOnly value={state.link} aria-label={state.linkLabel ?? "Link"} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 rounded-[4px] border border-line-strong bg-surface px-3 py-2 font-mono text-sm text-text" />
            <button
              type="button"
              className="font-ui min-h-10 rounded-[4px] border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-paper-2"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(state.link!);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                } catch {
                  /* the field is selectable as a fallback */
                }
              }}
            >
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
        </div>
      )}
      {onClose && (state.link || state.ok) && (
        <button type="button" onClick={onClose} className="font-ui text-xs font-semibold text-muted underline">
          Hide this message
        </button>
      )}
    </div>
  );
}

/**
 * A form that runs a server action without a page reload. Fields are cleared after success. `confirm` asks first.
 * Results show in the nearest NoticeScope, or right above the form when there is none.
 */
export function ActionForm({
  action,
  children,
  className,
  confirm,
  keepOnSuccess,
  bubble,
}: {
  action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>;
  children: ReactNode;
  className?: string;
  confirm?: string;
  keepOnSuccess?: boolean;
  /** Show the result in the enclosing message area instead of the nearest one (for forms whose own row disappears). */
  bubble?: boolean;
}) {
  const own = useContext(ScopeCtx);
  const scope = bubble ? (own?.outer ?? own) : own;
  const formRef = useRef<HTMLFormElement>(null);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  // The result is handed to the message area inside the action itself, not in an effect: when the action changes the page
  // (for example a button row that is replaced), this form is gone before any effect could run.
  const run = async (prev: ActionResult, fd: FormData) => {
    const r = await action(prev, fd);
    if (r) {
      scopeRef.current?.push(r);
      if (r.ok && !r.error && !keepOnSuccess) formRef.current?.reset();
    }
    return r;
  };
  const [state, dispatch, pending] = useActionState(run, undefined);
  return (
    <PendingCtx.Provider value={pending}>
      {!scope && <Notice state={state} />}
      <form
        ref={formRef}
        className={className}
        onSubmit={(e) => {
          e.preventDefault();
          if (confirm && !window.confirm(confirm)) return;
          const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
          startTransition(() => dispatch(fd));
        }}
      >
        {children}
      </form>
    </PendingCtx.Provider>
  );
}

export function SubmitButton({ children, variant = "primary", className, busy = "Working" }: { children: ReactNode; variant?: "primary" | "secondary" | "danger" | "ghost"; className?: string; busy?: string }) {
  const pending = useContext(PendingCtx);
  return (
    <Button type="submit" variant={variant} disabled={pending} className={className}>
      {pending ? busy : children}
    </Button>
  );
}
