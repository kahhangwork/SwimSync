"use client";

import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import { useTableSort } from "@/components/Table";
import { EmptyState } from "@/components/ui/EmptyState";
import { heldUpMonths } from "./domain/lessonRows";
import { useLessons } from "./domain/useLessons";
import { LessonsToolbar } from "./ui/LessonsToolbar";
import { lessonSort, LessonsTable } from "./ui/LessonsTable";

export default function LessonsPage() {
  return (
    <Suspense fallback={<div className="text-body text-ink-muted">Loading…</div>}>
      <LessonsInner />
    </Suspense>
  );
}

function LessonsInner() {
  const l = useLessons();
  const sort = useTableSort({ key: "when", accessors: lessonSort });

  const filtered = !!(l.location || l.coach);
  const missing = l.mode === "needs" && !filtered && !l.loading && !l.error ? Math.max(0, (l.backlogCount ?? 0) - l.lessons.length) : 0;

  if (l.deciding) {
    return (
      <div>
        <PageHeader title="Lessons to mark" />
        <p className="text-body text-ink-muted">Loading…</p>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Lessons to mark" />

      <LessonsToolbar
        mode={l.mode}
        anchor={l.anchor}
        range={l.range}
        backlogCount={l.backlogCount ?? null}
        location={l.location}
        coach={l.coach}
        locations={l.locations}
        coachOptions={l.coachOptions}
        heldUp={l.mode === "needs" && !l.loading && !l.error ? heldUpMonths(l.lessons, l.today) : ""}
        setParams={l.setParams}
        bumpFloor={l.bumpFloor}
      />

      {l.error && <div role="alert" className="mb-3 rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-body text-status-danger-text">Could not load lessons: {l.error}</div>}
      {l.loading && <p className="text-body text-ink-muted">Loading…</p>}

      {missing > 0 && (
        <p role="alert" className="mb-3 text-body text-status-danger-text">
          {l.lessons.length > 0 && "Not everything is listed. "}
          {missing} {l.lessons.length > 0 && "more "}{missing === 1 ? "lesson" : "lessons"} still {missing === 1 ? "needs" : "need"} marking,
          but the list could not show {missing === 1 ? "it" : "them"}. Reload to try again.
        </p>
      )}
      {!l.loading && !l.error && l.lessons.length === 0 &&
        (filtered ? (
          <p className="text-body text-ink-secondary">No lessons match these filters.</p>
        ) : missing > 0 ? null : l.mode === "needs" && l.backlogCount === undefined ? (
          <p className="text-body text-ink-muted">Loading…</p>
        ) : l.mode === "needs" && l.backlogCount === null ? (
          <p role="alert" className="text-body text-status-danger-text">
            Nothing is listed, but the number of unmarked lessons could not be checked. Reload to try again.
          </p>
        ) : (
          <EmptyState title={l.mode === "needs" ? "Everything up to today is marked. Nothing needs attention." : "No lessons in this week."} />
        ))}

      {!l.loading && !l.error && l.lessons.length > 0 && (
        <LessonsTable sort={sort} lessons={l.lessons} today={l.today} markFrom={l.markFrom} />
      )}
    </div>
  );
}
