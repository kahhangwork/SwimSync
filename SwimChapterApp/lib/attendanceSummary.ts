
import { countMarked } from "./attendanceCompleteness";

export type DbStatus =
  | "present"
  | "absent"
  | "cancelled_rain"
  | "cancelled_coach"
  | "trial_paid"
  | "trial_free"
  | "holiday";

export type LessonProgress =
  | { kind: "no-students" }
  | { kind: "upcoming" }
  | { kind: "unmarked" }
  | { kind: "partial"; marked: number; total: number }
  | { kind: "complete"; total: number };

export function lessonProgress(
  expectedIds: readonly string[],
  markedIds: Set<string> | undefined,
  opts: { hasEnded: boolean }
): LessonProgress {
  const total = expectedIds.length;
  if (total === 0) return { kind: "no-students" };

  const marked = countMarked(expectedIds, markedIds);

  if (marked === 0) {
    return opts.hasEnded ? { kind: "unmarked" } : { kind: "upcoming" };
  }
  if (marked < total) return { kind: "partial", marked, total };
  return { kind: "complete", total };
}

export function isFinished(progress: LessonProgress): boolean {
  return progress.kind === "complete";
}

const STATUS_ORDER: DbStatus[] = [
  "present",
  "absent",
  "cancelled_rain",
  "cancelled_coach",
  "trial_paid",
  "trial_free",
  "holiday",
];

export const STATUS_LABEL: Record<DbStatus, string> = {
  present: "present",
  absent: "absent",
  cancelled_rain: "cancelled (rain)",
  cancelled_coach: "cancelled (coach)",
  trial_paid: "trial (paid)",
  trial_free: "trial (free)",
  holiday: "public holiday",
};

export function summariseStatuses(
  expectedIds: readonly string[],
  statusByStudent: Map<string, DbStatus>
): { status: DbStatus; count: number }[] {
  const counts = new Map<DbStatus, number>();
  for (const id of expectedIds) {
    const status = statusByStudent.get(id);
    if (!status) continue;
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  return STATUS_ORDER.filter((s) => (counts.get(s) ?? 0) > 0).map((status) => ({
    status,
    count: counts.get(status)!,
  }));
}

export function formatSummary(
  counts: readonly { status: DbStatus; count: number }[]
): string {
  return counts
    .map((c) => `${c.count} ${STATUS_LABEL[c.status]}`)
    .join(" · ");
}

export function splitExpected(
  expected: readonly string[],
  bookedOnDate: readonly string[]
): { students: number; guests: number } {
  const booked = new Set(bookedOnDate);
  let guests = 0;
  for (const id of expected) if (booked.has(id)) guests++;
  return { students: expected.length - guests, guests };
}

export function formatAttendees(students: number, guests: number): string {
  const s = `${students} student${students === 1 ? "" : "s"}`;
  if (guests <= 0) return s;
  return `${s} + ${guests} guest${guests === 1 ? "" : "s"}`;
}

export function progressLabel(progress: LessonProgress): string {
  switch (progress.kind) {
    case "no-students": return "No students";
    case "upcoming":    return "Upcoming";
    case "unmarked":    return "Not marked";
    case "partial":     return `${progress.marked} of ${progress.total} marked`;
    case "complete":    return "Marked";
  }
}
