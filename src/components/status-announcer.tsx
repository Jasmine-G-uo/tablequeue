"use client";

import { useState } from "react";

/**
 * One screen-reader live region (PRD §6.4). It speaks `calledMessage` only when `status` changes
 * to `called` while mounted, so a page that opens already called, or a refresh that brings the
 * same status, says nothing. A change to any other status empties it. Render it once, at a fixed position, so it is never remounted.
 */
export function StatusAnnouncer({
  status,
  calledMessage,
}: {
  status: string | null;
  calledMessage: string;
}) {
  const [previous, setPrevious] = useState(status);
  const [message, setMessage] = useState("");
  // Adjusting state while rendering when a prop changes (React's documented pattern).
  if (status !== previous) {
    setPrevious(status);
    // Any other status empties it, so the called message is not read once it is out of date.
    setMessage(status === "called" ? calledMessage : "");
  }
  return (
    <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
      {message}
    </p>
  );
}
