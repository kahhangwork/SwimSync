"use client";

import { useEffect, useMemo } from "react";
import { PageHeader } from "@/components/PageHeader";
import { ListCount } from "@/components/ListCount";
import { usePageCount } from "@/components/usePageCount";

import { locationFilterOptions } from "./domain/locationOptions";
import { countActiveRetired } from "./domain/classRows";
import { useClassList } from "./domain/useClassList";
import { useRoster } from "./domain/useRoster";
import { useClassDrawer } from "./domain/useClassDrawer";
import { useExtraLesson } from "./domain/useExtraLesson";
import { useCancelLesson } from "./domain/useCancelLesson";
import { useRetire } from "./domain/useRetire";
import { useClassForm } from "./domain/useClassForm";
import { ClassToolbar } from "./ui/ClassToolbar";
import { ClassTable } from "./ui/ClassTable";
import { RosterDrawer } from "./ui/RosterDrawer";
import { ChangeStartModal } from "./ui/ChangeStartModal";
import { useChangeStart } from "./domain/useChangeStart";
import { useRemoveFromClass } from "./domain/useRemoveFromClass";
import { RemoveFromClassModal } from "./ui/RemoveFromClassModal";
import { otherActiveClassCount } from "./domain/classRoster";
import { useRosterLevel } from "./domain/useRosterLevel";
import { useRenameChild } from "./domain/useRenameChild";
import { RenameChildModal } from "./ui/RenameChildModal";
import { ExtraLessonModal } from "./ui/ExtraLessonModal";
import { CancelLessonModal } from "./ui/CancelLessonModal";
import { RetireModal } from "./ui/RetireModal";
import { ClassFormModal } from "./ui/ClassFormModal";
import { NewClassButton } from "./ui/NewClassButton";

export default function ClassesPage() {
  const list = useClassList();
  const roster = useRoster(list.classes);
  const changeStart = useChangeStart(() => roster.loadRoster());
  const removal = useRemoveFromClass(() => roster.loadRoster());
  const level = useRosterLevel(() => roster.loadRoster());
  const rename = useRenameChild(() => roster.loadRoster());
  const drawer = useClassDrawer(list.coaches);
  const extra = useExtraLesson();
  const cancel = useCancelLesson();
  const retire = useRetire(list.load);
  const form = useClassForm(list.load);

  useEffect(() => {
    list.load();
    list.loadCoaches();
    form.loadCategories();
    form.loadLocations();
    roster.loadRoster();
    level.loadLevels();
  }, []);

  const locationOptions = useMemo(
    () => locationFilterOptions(list.classes),
    [list.classes]
  );
  const openRoster = roster.rosterByClass.get(drawer.drawerClass?.id ?? "") ?? {
    enrolled: [],
    trials: [],
  };
  const { active: activeCount, retired: retiredCount } = countActiveRetired(
    list.classes
  );
  const count = usePageCount(list.showRetired ? list.classes.length : activeCount, { loading: list.loading, failed: list.loadFailed, capped: list.capped });

  return (
    <div>
      <PageHeader title="Classes" />

      <ClassToolbar
        search={list.search}
        onSearch={list.setSearch}
        locationOptions={locationOptions}
        locationFilter={list.locationFilter}
        onLocationFilter={list.setLocationFilter}
        showRetired={list.showRetired}
        onShowRetired={list.setShowRetired}
        retiredCount={retiredCount}
        loading={list.loading}
        capped={list.capped}
        retireError={retire.retireError}
        retireFor={retire.retireFor}
        action={<NewClassButton onOpen={form.openNew} />}
      />

      <ListCount
        className="mb-2"
        noun={list.showRetired ? "classes" : "active classes"}
        total={count}
        shown={list.filtered.length}
        narrowed={list.search.trim() !== "" || list.locationFilter !== ""}
      />

      <ClassTable
        filtered={list.filtered}
        loading={list.loading}
        rosterByClass={roster.rosterByClass}
        restoringId={retire.restoringId}
        onSeeStudents={drawer.setDrawerClass}
        onEdit={form.openEdit}
        onExtra={extra.openExtra}
        onCancel={cancel.openCancel}
        onRetire={(cls) => {
          retire.setRetireError(null);
          retire.setRetireFor(cls);
        }}
        onRestore={retire.handleRestore}
      />

      <RetireModal
        retireFor={retire.retireFor}
        onClose={() => {
          retire.setRetireFor(null);
          retire.setRetireError(null);
        }}
        retireError={retire.retireError}
        retireSaving={retire.retireSaving}
        onRetire={retire.handleRetire}
      />

      <CancelLessonModal
        cancelFor={cancel.cancelFor}
        onClose={() => cancel.setCancelFor(null)}
        cancelDate={cancel.cancelDate}
        onCancelDate={cancel.setCancelDate}
        cancelReason={cancel.cancelReason}
        onCancelReason={cancel.setCancelReason}
        cancelSaving={cancel.cancelSaving}
        cancelError={cancel.cancelError}
        cancelDone={cancel.cancelDone}
        onCancelLesson={cancel.handleCancelLesson}
      />

      <ExtraLessonModal
        extraFor={extra.extraFor}
        onClose={() => extra.setExtraFor(null)}
        extraDate={extra.extraDate}
        onExtraDate={extra.setExtraDate}
        extraReason={extra.extraReason}
        onExtraReason={extra.setExtraReason}
        extraSaving={extra.extraSaving}
        extraError={extra.extraError}
        extraDone={extra.extraDone}
        onSchedule={extra.handleScheduleExtra}
      />

      <RosterDrawer
        drawerClass={drawer.drawerClass}
        onClose={() => {
          drawer.setDrawerClass(null);
          level.clearError();
        }}
        rosterError={roster.rosterError}
        shadows={drawer.shadows}
        shadowError={drawer.shadowError}
        shadowBusy={drawer.shadowBusy}
        shadowPick={drawer.shadowPick}
        onShadowPick={drawer.setShadowPick}
        shadowFrom={drawer.shadowFrom}
        onShadowFrom={drawer.setShadowFrom}
        onAssignShadow={drawer.handleAssignShadow}
        onEndShadow={drawer.handleEndShadow}
        coaches={list.coaches}
        openRoster={openRoster}
        covMap={roster.covMap}
        onChangeStart={(s) =>
          drawer.drawerClass &&
          changeStart.open({
            studentId: s.student_id,
            fullName: s.full_name,
            classId: drawer.drawerClass.id,
            classTitle: drawer.drawerClass.title,
            enrolledAt: s.enrolled_at,
          })
        }
        levels={level.levels}
        savingLevelFor={level.savingFor}
        levelError={level.error}
        onSetLevel={level.setLevel}
        onRename={(s) => rename.open({ studentId: s.student_id, fullName: s.full_name })}
        onRemove={(s) =>
          drawer.drawerClass &&
          removal.open({
            studentId: s.student_id,
            fullName: s.full_name,
            classId: drawer.drawerClass.id,
            classTitle: drawer.drawerClass.title,
            otherClasses: otherActiveClassCount(
              roster.enrolments,
              s.student_id,
              drawer.drawerClass.id
            ),
          })
        }
      />

      <ChangeStartModal c={changeStart} />
      <RemoveFromClassModal r={removal} />
      <RenameChildModal r={rename} />

      <ClassFormModal form={form} coaches={list.coaches} />
    </div>
  );
}
