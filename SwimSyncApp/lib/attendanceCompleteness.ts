
export type MarkedBySession = Map<string, Set<string>>;

export type EnrolmentSpan = {
  studentId: string;
  from: string;
  until: string | null;
};

export function studentsEnrolledOn(
  date: string,
  enrolments: readonly EnrolmentSpan[]
): string[] {
  const ids = enrolments
    .filter((e) => e.from <= date && (e.until === null || date <= e.until))
    .map((e) => e.studentId);
  return [...new Set(ids)];
}

export function isLessonFullyMarked(
  expectedStudentIds: readonly string[],
  markedStudentIds: Set<string> | undefined
): boolean {
  if (!markedStudentIds) return expectedStudentIds.length === 0;
  return expectedStudentIds.every((id) => markedStudentIds.has(id));
}

export function countMarked(
  expectedStudentIds: readonly string[],
  markedStudentIds: Set<string> | undefined
): number {
  if (!markedStudentIds) return 0;
  return expectedStudentIds.filter((id) => markedStudentIds.has(id)).length;
}

export function unmarkedStudents(
  expectedStudentIds: readonly string[],
  markedStudentIds: Set<string> | undefined
): string[] {
  if (!markedStudentIds) return [...expectedStudentIds];
  return expectedStudentIds.filter((id) => !markedStudentIds.has(id));
}

export function unmarkedDates(
  expectedDates: readonly string[],
  markedBySessionDate: Map<string, Set<string>>,
  enrolments: readonly EnrolmentSpan[],
  bookedByDate: Map<string, readonly string[]> = new Map()
): string[] {
  if (enrolments.length === 0 && bookedByDate.size === 0) return [];
  return expectedDates
    .filter((date) => {
      const expected = expectedStudentsOn(date, enrolments, bookedByDate);
      return (
        expected.length > 0 &&
        !isLessonFullyMarked(expected, markedBySessionDate.get(date))
      );
    })
    .sort();
}

export function expectedStudentsOn(
  date: string,
  enrolments: readonly EnrolmentSpan[],
  bookedByDate: Map<string, readonly string[]>
): string[] {
  const enrolled = studentsEnrolledOn(date, enrolments);
  const booked = bookedByDate.get(date);
  if (!booked || booked.length === 0) return enrolled;
  return [...new Set([...enrolled, ...booked])];
}
