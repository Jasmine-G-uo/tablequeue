"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** At most 10 s (PRD US-03), with margin. */
export const STATUS_POLL_MS = 5000;

/**
 * Re-renders the page's server components on a timer, so a call by staff shows up without any
 * action from the guest. `router.refresh()` keeps client state, so the announcer can still
 * compare the old status with the new one.
 */
export function StatusPoller() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), STATUS_POLL_MS);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
