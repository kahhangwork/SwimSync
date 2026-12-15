
import { toSgDate } from "@/lib/lessonDates";
import {
  type EnrolmentSpan,
  expectedStudentsOn,
  unmarkedStudents,
} from "@/lib/attendanceCompleteness";
import type {
  CoverageEnrolment,
  CoverageAttendance,
  CoverageBooking,
} from "@/lib/classCoverage";

export type OverrideSession = {
  id: string;
  class_id: string;
  title: string;
  session_date: string;
};

export type UnmarkedOverrideLesson = {
  sessionId: string;
  title: string;
  sessionDate: string;
  unmarkedCount: number;
};

export function unmarkedOverrideLessons(
  sessions: readonly OverrideSession[],
  enrolments: readonly CoverageEnrolment[],
  attendance: readonly CoverageAttendance[],
  bookings: readonly CoverageBooking[],
  today: string
): UnmarkedOverrideLesson[] {
  const markedBySession = new Map<string, Set<string>>();
  for (const a of attendance) {
    const set = markedBySession.get(a.lesson_session_id) ?? new Set<string>();
    set.add(a.student_id);
    markedBySession.set(a.lesson_session_id, set);
  }

  const result: UnmarkedOverrideLesson[] = [];

  for (const s of sessions) {
    if (s.session_date > today) continue;

    const spans: EnrolmentSpan[] = enrolments
      .filter((e) => e.class_id === s.class_id)
      .map((e) => ({
        studentId: e.student_id,
        from: toSgDate(e.enrolled_at),
        until: e.unenrolled_at ? toSgDate(e.unenrolled_at) : null,
      }));

    const bookedByDate = new Map<string, string[]>();
    for (const b of bookings) {
      if (b.class_id !== s.class_id) continue;
      const list = bookedByDate.get(b.session_date) ?? [];
      list.push(b.student_id);
      bookedByDate.set(b.session_date, list);
    }

    const expected = expectedStudentsOn(s.session_date, spans, bookedByDate);
    const missing = unmarkedStudents(expected, markedBySession.get(s.id));
    if (missing.length > 0) {
      result.push({
        sessionId: s.id,
        title: s.title,
        sessionDate: s.session_date,
        unmarkedCount: missing.length,
      });
    }
  }

  return result.sort((a, b) => a.sessionDate.localeCompare(b.sessionDate));
}
