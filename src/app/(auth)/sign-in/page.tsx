import Link from "next/link";
import { PhoneShell } from "@/components/phone-shell";
import { ui } from "@/components/ui";
import { signInAction } from "../actions";
import { CredentialsForm } from "../credentials-form";

export const metadata = { title: "Sign in · TableQueue" };

export default function SignInPage() {
  return (
    <PhoneShell>
      <div className="flex w-full max-w-[540px] flex-col gap-5">
        <h1 className={ui.sentence}>Sign in</h1>
        <CredentialsForm
          action={signInAction}
          submitLabel="Sign in"
          passwordAutoComplete="current-password"
        />
        <p className={ui.note}>
          New here?{" "}
          <Link href="/register" className={ui.link}>
            Create an account
          </Link>
        </p>
      </div>
    </PhoneShell>
  );
}
