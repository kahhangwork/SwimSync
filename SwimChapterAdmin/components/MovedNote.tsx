"use client";

import { useEffect, useState } from "react";
import { MOVED_MARK, MOVED_NOTE } from "@/lib/movedAddress";

export function MovedNote() {
  const [moved, setMoved] = useState(false);

  useEffect(() => {
    if (window.location.hash !== MOVED_MARK) return;
    setMoved(true);
    window.history.replaceState(window.history.state, "", window.location.pathname);
  }, []);

  return moved ? (
    <p
      role="status"
      className="mb-4 rounded-card border border-status-info-border bg-status-info-bg px-4 py-3 text-body text-status-info-text"
    >
      {MOVED_NOTE}
    </p>
  ) : null;
}
