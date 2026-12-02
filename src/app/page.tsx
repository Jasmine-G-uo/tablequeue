import Link from "next/link";
import { PhoneShell } from "@/components/phone-shell";
import { ui } from "@/components/ui";

export default function Home() {
  return (
    <PhoneShell>
      <div className="flex w-full max-w-[420px] flex-col gap-5">
        <h1 className={ui.sentence}>TableQueue</h1>
        <p className={ui.facts}>
          Join the restaurant&apos;s waitlist from your phone and see how many parties are ahead.
        </p>
        <nav className="flex flex-col gap-3 lg:w-80">
          <Link href="/register" className={ui.buttonPrimary}>
            Create an account
          </Link>
          <Link href="/sign-in" className={ui.buttonQuiet}>
            Sign in
          </Link>
        </nav>
      </div>
    </PhoneShell>
  );
}
