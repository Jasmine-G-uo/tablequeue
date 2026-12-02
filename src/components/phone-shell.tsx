import type { ReactNode } from "react";

export type Surface = "page" | "waiting" | "called";

/**
 * The shared page frame (#14 final design): a full-height wrapper whose `data-surface` picks the
 * colour tokens, a header with the brand and, for signed-in pages, a "Sign out" pill, and the
 * content area. Each page renders it (it is not a layout), so the page decides the surface.
 */
export function PhoneShell({
  surface = "page",
  signOut,
  children,
}: {
  surface?: Surface;
  /** A server action that signs the user out; without it the header shows the brand only. */
  signOut?: () => Promise<void>;
  children: ReactNode;
}) {
  return (
    <div data-surface={surface} className="flex min-h-dvh flex-col bg-surface text-ink">
      <header className="flex min-h-14 items-center justify-between px-6 pt-2 lg:px-20 lg:pt-8">
        <span className="text-[15px] font-bold lg:text-lg">TableQueue</span>
        {signOut ? (
          <form action={signOut}>
            {/* The tap target is 44 px high; the visible pill inside it stays small. */}
            <button type="submit" className="inline-flex min-h-11 items-center rounded-full">
              <span className="rounded-full bg-pill px-3.5 py-1.5 text-base font-semibold text-on-pill">
                Sign out
              </span>
            </button>
          </form>
        ) : null}
      </header>
      <main className="flex flex-1 flex-col gap-5 px-6 pt-6 pb-6 lg:px-20 lg:pt-24">
        {children}
      </main>
    </div>
  );
}
