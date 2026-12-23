"use client";


import { usePermissions } from "@/components/PermissionsProvider";
import { PageHeader } from "@/components/PageHeader";
import { useSubstitutes } from "./domain/useSubstitutes";
import { CoveredTable } from "./ui/CoveredTable";
import { SubstitutesFilters } from "./ui/SubstitutesFilters";
import { SubstitutesTable } from "./ui/SubstitutesTable";

export default function LessonCoachesPage() {
  const readOnly = usePermissions().perms.levels.operations !== "edit";
  const s = useSubstitutes();
  const loadError = s.selected ? s.loadError : s.covered.error;

  return (
    <div>
      <PageHeader title="Substitutes" />

      {s.pickerError && (
        <div className="mb-3 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text">
          Could not load the classes and coaches. {s.pickerError}
        </div>
      )}

      {loadError && (
        <div className="mb-3 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text">
          Could not load the roster. {loadError}
        </div>
      )}

      {s.message && (
        <div className="mb-3 rounded-card bg-status-info-bg px-3 py-2 text-body text-status-info-text">
          {s.message}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-4">
      <SubstitutesFilters
        choices={s.classOptions}
        classId={s.classId}
        month={s.month}
        onClass={s.selectClass}
        onMonth={s.selectMonth}
      />
      {!s.selected && !s.month ? (
        <div className="w-full rounded-card border border-border bg-surface p-6 text-body text-ink-secondary">
          Choose a month to see its covered lessons.
        </div>
      ) : !s.selected ? (
        <CoveredTable
          key={s.month}
          readOnly={readOnly}
          lessons={s.covered.lessons}
          loading={s.covered.loading}
          loadError={s.covered.error ?? s.pickerError}
          busy={s.busy}
          onAssign={s.assignFirst}
          canChange={s.canOpen}
          onChange={s.openLesson}
        />
      ) : (
        <SubstitutesTable
          key={`${s.classId}:${s.month}`}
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
    </div>
  );
}
