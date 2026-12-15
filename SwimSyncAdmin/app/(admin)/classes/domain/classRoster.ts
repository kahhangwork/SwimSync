
export type RosterEnrolment = {
  class_id: string;
  is_active: boolean;
  enrolled_at: string;
  student_id: string;
  full_name: string;
  level_label: string | null;
  level_id: string | null;
};

export type RosterBooking = {
  class_id: string;
  session_date: string;
  student_id: string;
  full_name: string;
  level_label: string | null;
  cancelled_at: string | null;
};

export type EnrolledEntry = {
  student_id: string;
  full_name: string;
  level_label: string | null;
  level_id: string | null;
  enrolled_at: string;
};

export type TrialEntry = {
  student_id: string;
  full_name: string;
  level_label: string | null;
  session_date: string;
};

export type ClassRoster = {
  enrolled: EnrolledEntry[];
  trials: TrialEntry[];
};

export function buildClassRoster(
  enrolments: RosterEnrolment[],
  bookings: RosterBooking[],
  classId: string,
  today: string
): ClassRoster {
  const enrolled = enrolments
    .filter((e) => e.class_id === classId && e.is_active)
    .map((e) => ({
      student_id: e.student_id,
      full_name: e.full_name,
      level_label: e.level_label,
      level_id: e.level_id,
      enrolled_at: e.enrolled_at,
    }))
    .sort((a, b) => a.full_name.localeCompare(b.full_name));

  const trials = bookings
    .filter(
      (b) =>
        b.class_id === classId &&
        b.cancelled_at === null &&
        b.session_date >= today
    )
    .map((b) => ({
      student_id: b.student_id,
      full_name: b.full_name,
      level_label: b.level_label,
      session_date: b.session_date,
    }))
    .sort(
      (a, b) =>
        a.session_date.localeCompare(b.session_date) ||
        a.full_name.localeCompare(b.full_name)
    );

  return { enrolled, trials };
}

export function otherActiveClassCount(
  enrolments: RosterEnrolment[],
  studentId: string,
  classId: string
): number {
  return new Set(
    enrolments
      .filter(
        (e) => e.student_id === studentId && e.is_active && e.class_id !== classId
      )
      .map((e) => e.class_id)
  ).size;
}

export function formatStudentCount(
  enrolledCount: number,
  trialCount: number
): string {
  return trialCount > 0
    ? `${enrolledCount}+${trialCount}`
    : String(enrolledCount);
}

export function describeStudentCount(
  enrolledCount: number,
  trialCount: number
): string {
  const enrolledPart = `${enrolledCount} enrolled`;
  if (trialCount === 0) return enrolledPart;
  return `${enrolledPart} + ${trialCount} trial${
    trialCount === 1 ? "" : "s"
  } booked`;
}
