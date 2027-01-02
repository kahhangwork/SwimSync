import {
  toSgDate,
  type DayOfWeek,
} from "@/lib/lessonDates";
import {
  type EnrolmentSpan,
  isLessonFullyMarked,
  expectedStudentsOn,
} from "@/lib/attendanceCompleteness";
import { hasLessonEnded } from "@/lib/timeOfDay";
import {
  lessonProgress,
  summariseStatuses,
  formatSummary,
  splitExpected,
} from "@/lib/attendanceSummary";
import { lessonDatesInRange } from "@/lib/scheduleWeek";
import {
  lessonRole,
  canMark,
  lessonKey,
  type LessonRole,
} from "@/lib/coachRoster";
import type { WeekLesson, BacklogItem } from "../types";
import type { CoachClass, SessionInfo } from "./scheduleIndex";

const GUESTS_LAST: WeekLesson["children"][number]["guest"][] = [null, "Make-up", "Trial"];

export type ScheduleInput = {
  coachClasses: CoachClass[];
  sessionByClassDate: Map<string, SessionInfo>;
  sessionDatesByClass: Map<string, string[]>;
  bookedByClassDate: Map<string, Map<string, string[]>>;
  names?: Map<string, string>;
  notices?: Map<string, Set<string>>;
  makeups?: Set<string>;
  rosteredDates: Map<string, string[]>;
  assignmentByLesson: Map<string, unknown>;
  weekStart: string;
  weekEnd: string;
  backlogFrom: string;
  todayDate: string;
  nowMins: number;
};

export function buildSchedule({
  coachClasses,
  sessionByClassDate,
  sessionDatesByClass,
  bookedByClassDate,
  names = new Map(),
  notices = new Map(),
  makeups = new Set(),
  rosteredDates,
  assignmentByLesson,
  weekStart,
  weekEnd,
  backlogFrom,
  todayDate,
  nowMins,
}: ScheduleInput): {
  lessons: WeekLesson[];
  backlogItems: BacklogItem[];
  probeIds: string[];
} {
  const backlogItems: BacklogItem[] = [];
  const lessons: WeekLesson[] = [];
  const probeIds: string[] = [];

  for (const { cls, owned, shadowed } of coachClasses) {
    const enrolments = cls.student_class_enrolments ?? [];
    const enrolmentSpans: EnrolmentSpan[] = enrolments.map((e) => ({
      studentId: e.student_id as string,
      from: toSgDate(e.enrolled_at),
      until: e.unenrolled_at ? toSgDate(e.unenrolled_at) : null,
    }));
    const bookedHere =
      bookedByClassDate.get(cls.id) ?? new Map<string, string[]>();
    const sessionDates = sessionDatesByClass.get(cls.id) ?? [];
    const bookedDates = [...bookedHere.keys()];
    const rosteredHere = rosteredDates.get(cls.id) ?? [];

    const showsWholeSchedule = owned || shadowed;

    const datesIn = (from: string, to: string): string[] =>
      showsWholeSchedule
        ? lessonDatesInRange(
            cls.day_of_week as DayOfWeek,
            from,
            to,
            bookedDates,
            sessionDates
          )
        : rosteredHere.filter((d) => d >= from && d <= to);

    const roleAt = (date: string) =>
      lessonRole({
        ownsClass: owned,
        isSubstitute: assignmentByLesson.has(lessonKey(cls.id, date)),
        isClassShadow: shadowed,
      });

    const lessonAt = (date: string): WeekLesson => {
      const sess = sessionByClassDate.get(`${cls.id}:${date}`);
      const expected = sess?.cancelled
        ? expectedStudentsOn(date, [], bookedHere)
        : expectedStudentsOn(date, enrolmentSpans, bookedHere);
      const booked = bookedHere.get(date) ?? [];
      const split = splitExpected(expected, booked);
      const listed = sess?.cancelled ? expectedStudentsOn(date, enrolmentSpans, bookedHere) : expected;
      const told = notices.get(`${cls.id}:${date}`);
      return {
        classId: cls.id,
        date,
        startTime: cls.start_time,
        endTime: cls.end_time,
        title: cls.title,
        location: cls.locations?.name ?? "—",
        locationId: cls.location_id ?? null,
        address: cls.locations?.address ?? null,
        colour: cls.colour ?? null,
        sessionId: sess?.id ?? null,
        progress: lessonProgress(expected, sess?.markedStudentIds, {
          hasEnded: hasLessonEnded(date, todayDate, cls.end_time, nowMins),
        }),
        summary: formatSummary(
          summariseStatuses(expected, sess?.statusByStudent ?? new Map())
        ),
        students: split.students,
        guests: split.guests,
        children: listed.map((id): WeekLesson["children"][number] => ({
          id,
          name: names.get(id) ?? "A child",
          guest: makeups.has(`${cls.id}:${date}:${id}`) ? "Make-up" : booked.includes(id) ? "Trial" : null,
          status: sess?.statusByStudent.get(id) ?? null,
        })).sort((a, b) => GUESTS_LAST.indexOf(a.guest) - GUESTS_LAST.indexOf(b.guest)),
        told: expected.filter((id) => told?.has(id)),
        role: roleAt(date),
        classCoach: cls.coaches?.profiles?.full_name ?? null,
        cancelled: sess?.cancelled ?? false,
        cancelReason: sess?.cancelReason ?? null,
      };
    };

    for (const date of datesIn(weekStart, weekEnd)) {
      const card = lessonAt(date);
      lessons.push(card);
      if (owned && card.sessionId) {
        probeIds.push(card.sessionId);
      }
    }

    for (const date of datesIn(backlogFrom, todayDate)) {
      const sess = sessionByClassDate.get(`${cls.id}:${date}`);
      const expected = sess?.cancelled
        ? expectedStudentsOn(date, [], bookedHere)
        : expectedStudentsOn(date, enrolmentSpans, bookedHere);
      if (expected.length === 0) continue;
      if (isLessonFullyMarked(expected, sess?.markedStudentIds)) continue;
      if (!hasLessonEnded(date, todayDate, cls.end_time, nowMins)) continue;
      if (!canMark(roleAt(date))) continue;
      if (owned && sess) probeIds.push(sess.id);
      backlogItems.push({
        class_id: cls.id,
        class_title: cls.title,
        date,
        session_id: sess?.id ?? null,
        progress: lessonProgress(expected, sess?.markedStudentIds, {
          hasEnded: true,
        }),
        summary: formatSummary(
          summariseStatuses(expected, sess?.statusByStudent ?? new Map())
        ),
        lesson: lessonAt(date),
      });
    }
  }

  return { lessons, backlogItems, probeIds };
}

export function applyCoveredOut(
  backlogItems: BacklogItem[],
  lessons: WeekLesson[],
  coveredOut: Set<string>
): { ownBacklog: BacklogItem[]; weekCards: WeekLesson[] } {
  const ownBacklog = backlogItems.filter(
    (b) => !(b.session_id && coveredOut.has(b.session_id))
  );
  const weekCards = lessons.map((l) =>
    l.role === "owner" && l.sessionId && coveredOut.has(l.sessionId)
      ? { ...l, role: "covered" as LessonRole }
      : l
  );

  ownBacklog.sort((a, b) => b.date.localeCompare(a.date));
  return { ownBacklog, weekCards };
}
