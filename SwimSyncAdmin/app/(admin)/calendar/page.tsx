"use client";


import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import { useCalendar } from "./domain/useCalendar";
import { CalendarBody } from "./ui/CalendarBody";

export default function CalendarPage() {
  return (
    <Suspense fallback={<div className="text-body text-ink-muted">Loading…</div>}>
      <CalendarInner />
    </Suspense>
  );
}

function CalendarInner() {
  const calendar = useCalendar();

  return (
    <div>
      <PageHeader
        title="Calendar"
        subtitle="Every lesson of every coach. Hover for the roster, double-click to open a lesson."
      />
      <CalendarBody {...calendar} />
    </div>
  );
}
