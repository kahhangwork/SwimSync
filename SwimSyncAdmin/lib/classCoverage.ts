
import {
  expectedLessonDates,
  monthBounds,
  toSgDate,
  type DayOfWeek,
} from "./lessonDates";
import {
  type EnrolmentSpan,
  expectedStudentsOn,
  unmarkedDates,
} from "./attendanceCompleteness";

export type CoverageClass = {
  id: string;
  title: string;
  day_of_week: string;
  is_active?: boolean;
  deactivated_at?: string | null;
};

export type CoverageEnrolment = {
  class_id: string;
  student_id: string;
  is_active: boolean;
  enrolled_at: string;
  unenrolled_at: string | null;
};

export type CoverageSession = {
  id: string;
  class_id: string;
  session_date: string;
};

export type CoverageAttendance = {
  lesson_session_id: string;
  student_id: string;
};

export type CoverageBooking = {
  class_id: string;
  student_id: string;
  session_date: string;
};

export type ClassCoverage = {
  classId: string;
  title: string;
  expected: number;
  marked: number;
  missingDates: string[];
};

export function computeClassCoverage(
  classes: CoverageClass[],
  enrolments: CoverageEnrolment[],
  sessions: CoverageSession[],
  attendance: CoverageAttendance[],
  billingMonth: string,
  today: string,
  bookings: CoverageBooking[] = []
): ClassCoverage[] {
  const bounds = monthBounds(billingMonth);
  if (!bounds.start) return [];

  const markedBySession = new Map<string, Set<string>>();
  for (const a of attendance) {
    const set = markedBySession.get(a.lesson_session_id) ?? new Set<string>();
    set.add(a.student_id);
    markedBySession.set(a.lesson_session_id, set);
  }

  const coverage: ClassCoverage[] = [];

  for (const cls of classes) {
    const classEnrolments = enrolments.filter((e) => e.class_id === cls.id);
    const activeStudentIds = classEnrolments
      .filter((e) => e.is_active)
      .map((e) => e.student_id);

    const enrolmentSpans: EnrolmentSpan[] = classEnrolments.map((e) => ({
      studentId: e.student_id,
      from: toSgDate(e.enrolled_at),
      until: e.unenrolled_at ? toSgDate(e.unenrolled_at) : null,
    }));

    const bookedByDate = new Map<string, string[]>();
    for (const b of bookings) {
      if (b.class_id !== cls.id) continue;
      const list = bookedByDate.get(b.session_date) ?? [];
      list.push(b.student_id);
      bookedByDate.set(b.session_date, list);
    }

    if (classEnrolments.length === 0 && bookedByDate.size === 0) continue;

    const enrolmentDates = classEnrolments.map((e) => toSgDate(e.enrolled_at));
    const earliest = enrolmentDates.sort()[0];

    const from = earliest > bounds.start ? earliest : bounds.start;
    const to = today < bounds.end ? today : bounds.end;

    const lastScheduled: string | null =
      cls.is_active !== false
        ? to
        : cls.deactivated_at
        ? toSgDate(cls.deactivated_at)
        : null;

    const expectedTo =
      lastScheduled === null || lastScheduled < from
        ? null
        : lastScheduled < to
        ? lastScheduled
        : to;

    const patternDates =
      expectedTo === null
        ? []
        : expectedLessonDates(cls.day_of_week as DayOfWeek, from, expectedTo);

    const sessionDates = sessions
      .filter((s) => s.class_id === cls.id)
      .map((s) => s.session_date)
      .filter((d) => d >= bounds.start && d <= to);

    const expectedDates = [
      ...new Set([...patternDates, ...sessionDates, ...bookedByDate.keys()]),
    ].sort();
    if (expectedDates.length === 0) continue;

    const markedByDate = new Map<string, Set<string>>(
      sessions
        .filter((s) => s.class_id === cls.id)
        .map((s) => [
          s.session_date,
          markedBySession.get(s.id) ?? new Set<string>(),
        ])
    );

    const missingDates = unmarkedDates(
      expectedDates,
      markedByDate,
      enrolmentSpans,
      bookedByDate
    );

    const countedDates = expectedDates.filter(
      (d) => expectedStudentsOn(d, enrolmentSpans, bookedByDate).length > 0
    );

    if (
      activeStudentIds.length === 0 &&
      bookedByDate.size === 0 &&
      countedDates.length === 0
    ) {
      continue;
    }

    coverage.push({
      classId: cls.id,
      title: cls.title,
      expected: countedDates.length,
      marked: countedDates.length - missingDates.length,
      missingDates,
    });
  }

  return coverage;
}
