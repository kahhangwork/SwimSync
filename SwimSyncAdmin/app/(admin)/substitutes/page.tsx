"use client";


import { PageHeader } from "@/components/PageHeader";
import { useSubstitutes } from "./domain/useSubstitutes";
import { SubstitutesFilters } from "./ui/SubstitutesFilters";
import { SubstitutesTable } from "./ui/SubstitutesTable";

export default function LessonCoachesPage() {
  const s = useSubstitutes();

  return (
    <div>
      <PageHeader
        title="Substitutes"
        subtitle="Who is teaching each lesson — assign a substitute when the class's coach is away"
      />

      <SubstitutesFilters
        classes={s.classes}
        classId={s.classId}
        month={s.month}
        onClass={s.selectClass}
        onMonth={s.selectMonth}
      />

      <p className="mb-4 max-w-3xl text-label text-ink-muted">
        A lesson with no assignment is taught by the class&rsquo;s own coach —
        that is the normal state, and nothing needs recording for it. Assigning
        a substitute moves that <strong>one</strong> lesson onto their list: they
        mark the attendance and are paid their own rate, and the class&rsquo;s
        coach is paid nothing for it. A shadow sees the lesson and is paid their
        own rate as well, but never marks it.
      </p>

      {s.pickerError && (
        <div className="mb-3 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text">
          Could not load the classes and coaches: {s.pickerError}. Names may show
          as &ldquo;Unknown coach&rdquo; and the pickers may be empty — reload
          before assigning anybody.
        </div>
      )}

      {s.loadError && (
        <div className="mb-3 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text">
          Could not load the roster: {s.loadError}. The lessons below are
          incomplete — do not read an empty row as &ldquo;no substitute&rdquo;.
        </div>
      )}

      {s.message && (
        <div className="mb-3 rounded-card bg-status-info-bg px-3 py-2 text-body text-status-info-text">
          {s.message}
        </div>
      )}

      {!s.selected ? (
        <div className="rounded-card border border-border bg-surface p-6 text-body text-ink-secondary">
          Choose a class to see its lessons.
        </div>
      ) : (
        <SubstitutesTable
          selected={s.selected}
          coaches={s.coaches}
          lessons={s.lessons}
          loading={s.loading}
          loadError={s.loadError}
          busy={s.busy}
          picking={s.picking}
          pickedCoach={s.pickedCoach}
          setPickedCoach={s.setPickedCoach}
          setPicking={s.setPicking}
          openPicker={s.openPicker}
          handleAssign={s.handleAssign}
          handleRemove={s.handleRemove}
        />
      )}
    </div>
  );
}
