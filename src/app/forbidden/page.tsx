import Link from "next/link";
import { PhoneShell } from "@/components/phone-shell";
import { ui } from "@/components/ui";

export const metadata = { title: "Not allowed · TableQueue" };

export default function ForbiddenPage() {
  return (
    <PhoneShell>
      <div className="flex w-full max-w-[540px] flex-col gap-5">
        <h1 className={ui.sentence}>You don&apos;t have access to this page</h1>
        <p className={ui.facts}>This page is for a different kind of account.</p>
        <Link href="/" className={ui.link}>
          Go to the home page
        </Link>
      </div>
    </PhoneShell>
  );
}
