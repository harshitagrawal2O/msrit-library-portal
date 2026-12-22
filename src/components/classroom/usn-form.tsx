"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { enterUsnAction, type UsnState } from "@/lib/classroom/student-actions";

/** Step 1 for students: type the USN. */
export function UsnForm({ code }: { code: string }) {
  const [state, action, pending] = useActionState(enterUsnAction.bind(null, code) as (s: UsnState, f: FormData) => Promise<UsnState>, undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      {state?.error && <Alert tone="error">{state.error}</Alert>}
      <Field label="Your USN" htmlFor="usn" hint="For example 1MS23CI040. Capital letters are added for you.">
        <Input
          id="usn"
          name="usn"
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          maxLength={20}
          required
          className="min-h-12 font-mono text-lg uppercase tracking-wide"
          aria-invalid={!!state?.error}
        />
      </Field>
      <Button type="submit" disabled={pending} className="min-h-12 w-full text-base">
        {pending ? "Checking" : "Continue"}
      </Button>
    </form>
  );
}
