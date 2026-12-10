"use client";

import { useState } from "react";

/**
 * One screen-reader live region (PRD §6.4). On a change of `status` while mounted it speaks
 * `calledMessage` for `called`, `outcomeMessage` for any other status the caller gives one for
 * (the guest view: the final outcome), and is empty otherwise, so nothing out of date stays in
 * it. A page that opens with any status, or a refresh that brings the same status, says nothing.
 * Render it once, at a fixed position, so it is never remounted.
 */
export function StatusAnnouncer({
  status,
  calledMessage,
  outcomeMessage = "",
}: {
  status: string | null;
  calledMessage: string;
  outcomeMessage?: string;
}) {
  const [previous, setPrevious] = useState(status);
  const [message, setMessage] = useState("");
  // Adjusting state while rendering when a prop changes (React's documented pattern).
  if (status !== previous) {
    setPrevious(status);
    setMessage(status === "called" ? calledMessage : outcomeMessage);
  }
  return (
    <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
      {message}
    </p>
  );
}
