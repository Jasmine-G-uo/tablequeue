import Link from "next/link";
import { PhoneShell } from "@/components/phone-shell";
import { ui } from "@/components/ui";
import { registerAction } from "../actions";
import { CredentialsForm } from "../credentials-form";

export const metadata = { title: "Create an account · TableQueue" };

export default function RegisterPage() {
  return (
    <PhoneShell>
      <div className="flex w-full max-w-[420px] flex-col gap-5">
        <h1 className={ui.sentence}>Create an account</h1>
        <CredentialsForm
          action={registerAction}
          submitLabel="Create account"
          passwordAutoComplete="new-password"
        />
        <p className={ui.note}>
          Already registered?{" "}
          <Link href="/sign-in" className={ui.link}>
            Sign in
          </Link>
        </p>
      </div>
    </PhoneShell>
  );
}
