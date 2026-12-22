
import { capitalizeDay, formatTime } from "@/lib/utils";
import { dayOfWeekOrder } from "@/lib/tableSort";
import type { EnrolledClass, StudentRow } from "../types";
import type { StudentSelectRow } from "../dao/students.repo";

export function countLessons(att: { student_id: string }[] | null): Map<string, number> {
  const lessonCount = new Map<string, number>();
  for (const a of att ?? []) {
    lessonCount.set(a.student_id, (lessonCount.get(a.student_id) ?? 0) + 1);
  }
  return lessonCount;
}

export function toStudentRow(s: StudentSelectRow, lessonCount: Map<string, number>): StudentRow {
  const classes: EnrolledClass[] = (s.student_class_enrolments ?? [])
    .filter((e) => e.is_active && e.classes)
    .map((e) => ({
      id: e.classes!.id,
      title: e.classes!.title,
      coach_name: e.classes!.coaches?.profiles?.full_name ?? null,
      day: e.classes!.day_of_week ?? null,
      start: e.classes!.start_time ? formatTime(e.classes!.start_time) : null,
      start_time: e.classes!.start_time ?? null,
    }))
    .sort(
      (a: EnrolledClass, b: EnrolledClass) =>
        (dayOfWeekOrder(a.day) ?? 7) - (dayOfWeekOrder(b.day) ?? 7) ||
        (a.start_time ?? "").localeCompare(b.start_time ?? "")
    );
  return {
    id: s.id,
    full_name: s.full_name,
    date_of_birth: s.date_of_birth,
    gender: s.gender,
    level_id: s.level_id,
    level_label: s.tenant_levels?.label ?? null,
    assignment_status: s.assignment_status,
    is_active: s.is_active,
    inactivated_at: s.inactivated_at,
    parent_id: s.parent_students?.[0]?.parents?.id ?? null,
    parent_name: s.parent_students?.[0]?.parents?.profiles?.full_name ?? "—",
    classes,
    class_sort_key: classSortKey(classes, s.full_name),
    coach_name: classes[0]?.coach_name ?? null,
    lessons: lessonCount.get(s.id) ?? 0,
  };
}

export function classSortKey(classes: EnrolledClass[], fullName: string): string | null {
  const first = classes[0];
  if (!first) return null;
  const day = dayOfWeekOrder(first.day);
  if (day === null || !first.start_time) return null;
  return `${day}|${first.start_time}|${fullName.toLowerCase()}`;
}

export function statusLabel(s: Pick<StudentRow, "is_active" | "assignment_status">): string {
  if (!s.is_active) return "Inactive";
  if (s.assignment_status === "assigned") return "Assigned";
  return "Unassigned";
}

export const classTime = (c: Pick<EnrolledClass, "title" | "day" | "start">) =>
  [c.day ? capitalizeDay(c.day) : c.title, c.start].filter(Boolean).join(" ");

export const isUnclaimed = (s: { parent_id: string | null }) => s.parent_id === null;

export type ListFilters = {
  statusFilter: string;
  lowOnly: boolean;
  unclaimedOnly: boolean;
};

export function matchesFilters(
  s: StudentRow,
  f: ListFilters,
  runningLow: (s: StudentRow) => boolean
): boolean {
  const label = statusLabel(s);
  const matchStatus =
    f.statusFilter === "All" ||
    (f.statusFilter === "Active" ? s.is_active : label === f.statusFilter);
  const matchLow = !f.lowOnly || runningLow(s);
  const matchUnclaimed = !f.unclaimedOnly || isUnclaimed(s);
  return matchStatus && matchLow && matchUnclaimed;
}
