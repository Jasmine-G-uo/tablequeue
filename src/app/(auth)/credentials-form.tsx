"use client";

import { useActionState } from "react";
import { ui } from "@/components/ui";
import type { FormState } from "./actions";

export function CredentialsForm({
  action,
  submitLabel,
  passwordAutoComplete,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  submitLabel: string;
  passwordAutoComplete: "current-password" | "new-password";
}) {
  const [state, formAction, pending] = useActionState(action, undefined);

  return (
    <form action={formAction} className={ui.form} noValidate>
      <label className="block">
        <span className={ui.label}>Email</span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          // React resets the form after the action; give back what the visitor typed.
          defaultValue={state?.values?.email}
          className={ui.field}
        />
      </label>
      <label className="block">
        <span className={ui.label}>Password</span>
        <input
          name="password"
          type="password"
          autoComplete={passwordAutoComplete}
          required
          minLength={8}
          className={ui.field}
        />
      </label>
      <p role="alert" aria-live="polite" className="min-h-6 text-[15px] font-semibold text-error">
        {state?.error}
      </p>
      <button type="submit" disabled={pending} className={ui.buttonPrimary}>
        {pending ? "Please wait…" : submitLabel}
      </button>
    </form>
  );
}
