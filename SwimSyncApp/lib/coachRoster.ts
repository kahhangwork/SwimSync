
export type RosterAssignment = {
  sessionId: string;
  classId: string;
  date: string;
};

export type LessonRole =
  | "owner"
  | "cover"
  | "shadow"
  | "covered";

export function lessonKey(classId: string, date: string): string {
  return `${classId}:${date}`;
}

type SessionEmbedIn = { id?: unknown; class_id?: unknown; session_date?: unknown };
export type AssignmentRowIn = {
  lesson_session_id?: unknown;
  lesson_sessions?: SessionEmbedIn | SessionEmbedIn[] | null;
};

export function parseAssignments(rows: readonly AssignmentRowIn[] | null): RosterAssignment[] {
  const out: RosterAssignment[] = [];
  for (const row of rows ?? []) {
    const embed = Array.isArray(row?.lesson_sessions)
      ? row.lesson_sessions[0]
      : row?.lesson_sessions;
    const classId = embed?.class_id;
    const date = embed?.session_date;
    const sessionId = embed?.id ?? row?.lesson_session_id;
    if (typeof classId !== "string" || typeof date !== "string") continue;
    if (typeof sessionId !== "string") continue;
    out.push({ sessionId, classId, date });
  }
  return out;
}

export function assignmentsByLesson(
  assignments: readonly RosterAssignment[]
): Map<string, RosterAssignment> {
  const map = new Map<string, RosterAssignment>();
  for (const a of assignments) map.set(lessonKey(a.classId, a.date), a);
  return map;
}

export function rosteredDatesByClass(
  assignments: readonly RosterAssignment[]
): Map<string, string[]> {
  const byClass = new Map<string, Set<string>>();
  for (const a of assignments) {
    const set = byClass.get(a.classId) ?? new Set<string>();
    set.add(a.date);
    byClass.set(a.classId, set);
  }
  const out = new Map<string, string[]>();
  for (const [classId, dates] of byClass) out.set(classId, [...dates].sort());
  return out;
}

export function lessonRole(opts: {
  ownsClass: boolean;
  isSubstitute?: boolean;
  isClassShadow?: boolean;
  coveredOut?: boolean;
}): LessonRole {
  const { ownsClass, isSubstitute, isClassShadow, coveredOut } = opts;

  if (isSubstitute) return ownsClass ? "owner" : "cover";

  if (isClassShadow) return "shadow";
  if (!ownsClass) return "covered";
  return coveredOut ? "covered" : "owner";
}

export function canMark(role: LessonRole): boolean {
  return role === "owner" || role === "cover";
}

export function roleBadge(role: LessonRole): string | null {
  switch (role) {
    case "cover":   return "Covering";
    case "shadow":  return "Shadowing";
    case "covered": return "Covered";
    case "owner":   return null;
  }
}

export function roleNotice(
  role: LessonRole
): { title: string; detail: string } | null {
  switch (role) {
    case "shadow":
      return {
        title: "You're shadowing this lesson",
        detail:
          "The main coach records attendance. You can see who is expected so you know the class.",
      };
    case "covered":
      return {
        title: "Another coach is teaching this lesson",
        detail:
          "Whoever your admin rostered to teach it marks it. Ask your admin if that isn't right.",
      };
    default:
      return null;
  }
}

export const MAX_PROBE = 200;

export function coveredOutFrom(
  asked: readonly string[],
  mine: readonly unknown[]
): Set<string> {
  const askedSet = new Set(asked);
  if (askedSet.size === 0 || askedSet.size > MAX_PROBE) return new Set();
  if (!mine.every((x) => typeof x === "string" && askedSet.has(x))) {
    return new Set();
  }
  const mineSet = new Set(mine as string[]);
  return new Set([...askedSet].filter((id) => !mineSet.has(id)));
}
