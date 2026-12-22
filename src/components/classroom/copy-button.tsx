"use client";

import { useEffect, useState } from "react";
import { Button, Field, Input } from "@/components/ui";

/** Copy a value to the clipboard, with a Share button where the phone offers one. */
export function CopyButton({ value, label = "Copy link", shareTitle }: { value: string; label?: string; shareTitle?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator.share === "function"), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      // clipboard blocked (plain http, old browser): select the text so the person can copy it by hand
      const el = document.getElementById("share-link") as HTMLInputElement | null;
      el?.select();
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2500);
  }

  return (
    <span className="inline-flex flex-wrap gap-2">
      <Button type="button" variant="secondary" onClick={copy} aria-live="polite">
        {state === "copied" ? "Copied" : state === "failed" ? "Press Ctrl+C to copy" : label}
      </Button>
      {canShare && (
        <Button type="button" variant="secondary" onClick={() => navigator.share({ title: shareTitle ?? "Submission link", url: value }).catch(() => undefined)}>
          Share
        </Button>
      )}
    </span>
  );
}

/** The link in a read-only field that selects itself when tapped, with Copy and Share next to it. */
export function ShareLink({ value, shareTitle }: { value: string; shareTitle?: string }) {
  return (
    <div className="space-y-3">
      <Field label="Submission link" htmlFor="share-link">
        <Input id="share-link" readOnly value={value} onFocus={(e) => e.currentTarget.select()} className="font-mono text-sm" />
      </Field>
      <CopyButton value={value} shareTitle={shareTitle} />
    </div>
  );
}
