"use client";

import { useEffect, useMemo } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { PageHeader } from "@/components/PageHeader";
import { ListCount } from "@/components/ListCount";

import { useClassList } from "./domain/useClassList";
import { useRoster } from "./domain/useRoster";
import { useClassDrawer } from "./domain/useClassDrawer";
import { useExtraLesson } from "./domain/useExtraLesson";
import { useCancelLesson } from "./domain/useCancelLesson";
import { useRetire } from "./domain/useRetire";
import { useClassForm } from "./domain/useClassForm";
import { ClassToolbar } from "./ui/ClassToolbar";
import { ClassTable, hasNoClasses } from "./ui/ClassTable";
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
import { ClassFormWindow } from "./ui/ClassFormWindow";
import { NewClassButton } from "./ui/NewClassButton";

export default function ClassesPage() {
  const { perms: { levels: access }, tenantId } = usePermissions();
  const seesPay = access.wages !== "none";
  const seesPrice = access.pricing !== "none";
  const setsPrice = access.pricing === "edit";
  const model = useClassList();
  const { list } = model;
  const drawer = useClassDrawer(model.coaches);
  const rosterClasses = useMemo(() => {
    const selected = drawer.drawerClass;
    return selected && !model.classes.some(row => row.id === selected.id)
      ? [...model.classes, selected] : model.classes;
  }, [model.classes, drawer.drawerClass]);
  const roster = useRoster(rosterClasses);
  const changeStart = useChangeStart(() => roster.loadRoster());
  const removal = useRemoveFromClass(async () => {
    list.reload();
    await roster.loadRoster();
  });
  const level = useRosterLevel(() => roster.loadRoster());
  const rename = useRenameChild(() => roster.loadRoster());
  const extra = useExtraLesson();
  const cancel = useCancelLesson();
  const retire = useRetire(list.reload, model.coaches);
  const form = useClassForm(model.load, setsPrice);

  useEffect(() => {
    void model.loadCoaches(seesPay, tenantId);
    void form.loadCategories();
    void form.loadLocations();
    void roster.loadRoster();
    void level.loadLevels();
  }, []);

  const { page, pending, query } = list;
  const openRoster = roster.rosterByClass.get(drawer.drawerClass?.id ?? "") ?? {
    enrolled: [],
    trials: [],
  };
  const newClass = <NewClassButton onOpen={form.openNew} />;
  const canAdd = access.operations === "edit";
  const startsHere = canAdd && hasNoClasses(model);
  return (
    <div>
      <PageHeader title="Classes" />

      <ClassToolbar
        model={model}
        seesPrice={seesPrice}
        retireError={retire.retireError}
        retireFor={retire.retireFor}
        action={canAdd && !startsHere ? newClass : undefined}
        count={
          <ListCount
            noun={model.showRetired ? "classes" : "active classes"}
            total={model.summary && model.summary.active + (model.showRetired ? model.summary.retired : 0)}
            shown={pending ? undefined : page?.total}
            narrowed={!!query.search.trim() || Object.keys(query.filters).length > 0}
          />
        }
      />

      <ClassTable
        model={model}
        seesPrice={seesPrice}
        firstAction={startsHere ? newClass : undefined}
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
        pending={roster.pending}
        coverageError={roster.coverageError}
        onRetry={roster.loadRoster}
        shadows={drawer.shadows}
        shadowError={drawer.shadowError}
        shadowBusy={drawer.shadowBusy}
        shadowPick={drawer.shadowPick}
        onShadowPick={drawer.setShadowPick}
        shadowFrom={drawer.shadowFrom}
        onShadowFrom={drawer.setShadowFrom}
        onAssignShadow={drawer.handleAssignShadow}
        onEndShadow={drawer.handleEndShadow}
        coaches={model.coaches}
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

      <ClassFormWindow form={form} coaches={model.coaches} access={access} onSaved={model.load} />
    </div>
  );
}
