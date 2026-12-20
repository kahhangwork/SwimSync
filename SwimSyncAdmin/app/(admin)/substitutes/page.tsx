"use client";


import { usePermissions } from "@/components/PermissionsProvider";
import { PageHeader } from "@/components/PageHeader";
import { useSubstitutes } from "./domain/useSubstitutes";
import { SubstitutesFilters } from "./ui/SubstitutesFilters";
import { SubstitutesTable } from "./ui/SubstitutesTable";

export default function LessonCoachesPage() {
  const readOnly = usePermissions().perms.levels.operations !== "edit";
  const s = useSubstitutes();

  return (
    <div>
      <PageHeader title="Substitutes" />

      <SubstitutesFilters
        classes={s.classes}
        classId={s.classId}
        month={s.month}
        onClass={s.selectClass}
        onMonth={s.selectMonth}
      />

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
          readOnly={readOnly}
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
