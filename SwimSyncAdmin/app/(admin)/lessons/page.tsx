"use client";


import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import { useLessons } from "./domain/useLessons";
import { LessonsToolbar } from "./ui/LessonsToolbar";
import { LessonsList } from "./ui/LessonsList";

export default function LessonsPage() {
  return (
    <Suspense fallback={<div className="text-body text-ink-muted">Loading…</div>}>
      <LessonsInner />
    </Suspense>
  );
}

function LessonsInner() {
  const l = useLessons();

  return (
    <div>
      <PageHeader title="Lessons" subtitle="Every coach's lessons, by day. Click a lesson to mark attendance, arrange cover or book a guest." />

      <LessonsToolbar
        mode={l.mode}
        anchor={l.anchor}
        range={l.range}
        backlogCount={l.backlogCount}
        location={l.location}
        coach={l.coach}
        locations={l.locations}
        coachOptions={l.coachOptions}
        lessonsCount={l.lessons.length}
        setParams={l.setParams}
        bumpFloor={l.bumpFloor}
      />

      {l.error && <div role="alert" className="mb-3 rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-body text-status-danger-text">Could not load lessons: {l.error}</div>}
      {l.loading && <p className="text-body text-ink-muted">Loading…</p>}

      {!l.loading && !l.error && l.lessons.length === 0 && (
        <div className="rounded-card border border-dashed border-border-strong bg-surface p-8 text-center text-body text-ink-secondary">
          {l.mode === "needs" ? "Everything up to today is marked. Nothing needs attention." : "No lessons in this week."}
        </div>
      )}

      {!l.loading && l.lessons.length > 0 && (
        <LessonsList days={l.days} byDate={l.byDate} mode={l.mode} today={l.today} />
      )}
    </div>
  );
}
