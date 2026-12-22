"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import {
  changePasswordAction,
  forgotAction,
  loginAction,
  resetPasswordAction,
  setupAccountAction,
  studentLinkAction,
  type FormState,
} from "@/lib/auth/actions";

function Msg({ state }: { state: FormState }) {
  if (!state) return null;
  return (
    <>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && <Alert tone="ok">{state.ok}</Alert>}
      {state.devLink && (
        <Alert tone="warn">
          Development only (no mail server configured): <a className="break-all underline" href={state.devLink}>{state.devLink}</a>
        </Alert>
      )}
    </>
  );
}

export function LoginForm({ tab, next }: { tab: string; next?: string }) {
  const [state, action, pending] = useActionState(loginAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="tab" value={tab} />
      {next && <input type="hidden" name="next" value={next} />}
      <Msg state={state} />
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="username" required />
      </Field>
      <Field label="Password" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Signing in" : "Sign in"}
      </Button>
      <p className="text-center text-sm">
        <Link href="/login/forgot" className="text-sky underline">
          Forgot your password?
        </Link>
      </p>
    </form>
  );
}

export function StudentForm() {
  const [state, action, pending] = useActionState(studentLinkAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <p className="text-sm text-muted">Students do not need an account. Open the link your teacher shared, or paste it or its code here.</p>
      <Msg state={state} />
      <Field label="Submission link or code" htmlFor="link">
        <Input id="link" name="link" placeholder="K7M2QX4A" autoComplete="off" required />
      </Field>
      <Button type="submit" disabled={pending} className="w-full">
        Continue
      </Button>
    </form>
  );
}

export function ForgotForm() {
  const [state, action, pending] = useActionState(forgotAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <Msg state={state} />
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="username" required />
      </Field>
      <Button type="submit" disabled={pending} className="w-full">
        Send reset link
      </Button>
    </form>
  );
}

export function NewPasswordForm({ token, mode }: { token: string; mode: "reset" | "setup" }) {
  const [state, action, pending] = useActionState(mode === "reset" ? resetPasswordAction : setupAccountAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <Msg state={state} />
      <Field label="New password" htmlFor="password" hint="At least 10 characters, with letters and a number.">
        <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={10} />
      </Field>
      <Field label="Repeat the password" htmlFor="confirm">
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={10} />
      </Field>
      <Button type="submit" disabled={pending} className="w-full">
        {mode === "setup" ? "Set password and continue" : "Save new password"}
      </Button>
    </form>
  );
}

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <Msg state={state} />
      <Field label="Current password" htmlFor="current">
        <Input id="current" name="current" type="password" autoComplete="current-password" required />
      </Field>
      <Field label="New password" htmlFor="password" hint="At least 10 characters, with letters and a number.">
        <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={10} />
      </Field>
      <Field label="Repeat the new password" htmlFor="confirm">
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={10} />
      </Field>
      <Button type="submit" disabled={pending}>
        Change password
      </Button>
    </form>
  );
}
