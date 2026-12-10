import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { auth } from "@/auth";
import { requireStaff } from "@/lib/auth/guards";

export const metadata = { title: "Signing in · TableQueue" };

/**
 * Where sign-in lands (#15): staff go to the staff queue, guests to the guest page, and a visitor
 * without a session to sign-in. The sign-in action cannot tell the role before it redirects, so
 * this page decides once the session exists.
 */
export default function StartPage() {
  // Reading the session is request-time data, so it must sit behind Suspense (Next 16).
  return (
    <Suspense fallback={null}>
      <Start />
    </Suspense>
  );
}

async function Start(): Promise<never> {
  // Request time only, never a prerender (Auth.js mints a CSRF token while reading the session).
  await connection();
  const staff = await requireStaff(() => auth());
  if (staff.ok) redirect("/staff");
  if (staff.status === 401) redirect("/sign-in");
  // The guest page; it becomes /queue when #23 merges (plan, "Merging with #23").
  redirect("/account");
}
