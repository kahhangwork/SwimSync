"use client";



import { useParams } from "next/navigation";
import { useLessonDetail } from "./domain/useLessonDetail";
import { useAttendanceSave } from "./domain/useAttendanceSave";
import { useAbsenceNotices } from "./domain/useAbsenceNotices";
import { useMissedLessons } from "./domain/useMissedLessons";
import { useSubstitute } from "./domain/useSubstitute";
import { useGuestBooking } from "./domain/useGuestBooking";
import { useCancelLesson } from "./domain/useCancelLesson";
import { useLessonNav } from "./domain/useLessonNav";
import { LessonLoading, LessonLoadError } from "./ui/LessonState";
import { LessonAction } from "./ui/LessonAction";
import { LessonHeader } from "./ui/LessonHeader";
import { CancelledBanner } from "./ui/CancelledBanner";
import { NotALesson } from "./ui/NotALesson";
import { AttendancePanel } from "./ui/AttendancePanel";
import { CoachesPanel } from "./ui/CoachesPanel";
import { GuestsPanel } from "./ui/GuestsPanel";
import { CancelLessonModal } from "./ui/CancelLessonModal";
import { HolidayConfirmModal } from "./ui/HolidayConfirmModal";
import { MissedLessonModal } from "./ui/MissedLessonModal";
import { BookGuestModal } from "./ui/BookGuestModal";
import { LessonNavStrip } from "./ui/LessonNavStrip";
import { LeaveConfirmModal } from "./ui/LeaveConfirmModal";

export default function LessonPage() {
  const params = useParams<{ classId: string; date: string }>();
  const classId = params.classId;
  const date = params.date;
  return <LessonBody key={`${classId}|${date}`} classId={classId} date={date} />;
}

function LessonBody({ classId, date }: { classId: string; date: string }) {
  const ld = useLessonDetail(classId, date);
  const { loading, loadError, cls, cancelled, notALesson, reload } = ld;

  const sv = useAttendanceSave({
    classId,
    date,
    cls,
    actorId: ld.actorId,
    sessionId: ld.sessionId,
    roster: ld.roster,
    labels: ld.table.labels,
    notices: ld.notices,
    refreshLesson: ld.refreshLesson,
    fillsAbsent: ld.fillsAbsent,
    draft: ld.draft,
    setDraft: ld.setDraft,
    newRowsAllowed: ld.newRowsAllowed,
    reload,
  });
  const sub = useSubstitute({ classId, date, cls, coaches: ld.coaches, termsCoachId: ld.termsCoachId, attr: ld.attr, reload });
  const gb = useGuestBooking({ classId, date, cls, kids: ld.kids, trialKids: ld.trialKids, reload, setSaveMsg: sv.setSaveMsg });
  const cx = useCancelLesson(classId, date, reload, sv.setSaveMsg);
  const an = useAbsenceNotices({ classId, date, ld, setSaveMsg: sv.setSaveMsg });
  const ml = useMissedLessons({ classId, date, ld, setSaveMsg: sv.setSaveMsg });
  const busy = sv.saving || an.noticeBusy || ml.busy || !!(ml.enabled && ml.asking) || cx.cancelBusy || sub.coachBusy || gb.bookBusy;
  const nav = useLessonNav({
    classId,
    date,
    ld,
    busy,
  });

  if (loading) return <LessonLoading />;
  if (loadError || !cls) return <LessonLoadError loadError={loadError} />;

  return (
    <div>
      <LessonHeader date={date} cls={cls} />
      <fieldset disabled={busy} aria-busy={busy} className="min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-x-4">
          <LessonNavStrip nav={nav} />
          <div className="mb-4 ml-auto">
            <LessonAction cls={cls} ld={ld} cx={cx} />
          </div>
        </div>

        {cancelled && <CancelledBanner cancelled={cancelled} />}

        {notALesson ? (
          <NotALesson date={date} cls={cls} />
        ) : (
          <div className="grid gap-4 lg:grid-cols-3">
            <AttendancePanel cls={cls} ld={ld} sv={sv} gb={gb} an={an} ml={ml} />

            <div className="space-y-4">
              <CoachesPanel ld={ld} sub={sub} />
              <GuestsPanel date={date} ld={ld} gb={gb} />
            </div>
          </div>
        )}
      </fieldset>

      <CancelLessonModal date={date} cls={cls} cx={cx} />
      {!ml.enabled && <HolidayConfirmModal ld={ld} sv={sv} />}
      <MissedLessonModal ml={ml} labels={ld.table.labels} />
      <BookGuestModal date={date} cls={cls} ld={ld} gb={gb} />
      <LeaveConfirmModal nav={nav} />
    </div>
  );
}
