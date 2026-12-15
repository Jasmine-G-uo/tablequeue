"use server";

import { AuthError } from "next-auth";
import { signIn, signOut } from "@/auth";
import { signOutToSignIn } from "@/lib/auth/config";
import { registerGuest } from "@/lib/auth/users";
import type { AuthErrorCode } from "@/lib/auth/validation";
import { getPool } from "@/lib/db/pool";

/**
 * `values` gives the form back the email the visitor typed, since React resets a form after its
 * action. The password is never returned.
 */
export type FormState = { error: string; values?: { email: string } } | undefined;

/** The refused submit's message, with the typed email (text only) for the form to show again. */
function refused(error: string, email: FormDataEntryValue | null): FormState {
  return { error, values: { email: typeof email === "string" ? email : "" } };
}

const MESSAGES: Record<AuthErrorCode, string> = {
  invalid_email: "Enter a valid email address.",
  invalid_password: "Use a password of at least 8 characters (at most 72 bytes).",
  email_taken: "An account with this email already exists. Try signing in.",
  invalid_credentials: "Email or password is incorrect.",
};

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = formData.get("email");
  const password = formData.get("password");
  const result = await registerGuest(getPool(), { email, password });
  if (!result.ok) return refused(MESSAGES[result.error.code], email);
  try {
    // signIn redirects on success by throwing Next's redirect signal, so nothing runs after it.
    await signIn("credentials", { email, password, redirectTo: "/queue" });
  } catch (error) {
    // The account exists even if this sign-in failed (e.g. the email was locked beforehand).
    if (error instanceof AuthError) {
      return refused("Your account was created. Please sign in.", email);
    }
    throw error;
  }
}

export async function signInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = formData.get("email");
  try {
    await signIn("credentials", {
      email,
      password: formData.get("password"),
      // /start sends staff to /staff and guests to their page: only it knows the role (#15).
      redirectTo: "/start",
    });
  } catch (error) {
    // Any credentials failure, including a lockout, gets the same message (PRD US-01).
    if (error instanceof AuthError) return refused(MESSAGES.invalid_credentials, email);
    throw error;
  }
}

export async function signOutAction(): Promise<void> {
  await signOutToSignIn(signOut);
}
