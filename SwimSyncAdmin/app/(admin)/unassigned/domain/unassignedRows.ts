import type { ClassOption, Coach } from "../types";
import type { ClassOptionRow, CoachSelectRow } from "../dao/unassigned.repo";

export function formatTime(t: string): string {
  const [h, m] = t.split(":");
  const hour = parseInt(h, 10);
  return `${hour % 12 || 12}:${m} ${hour >= 12 ? "PM" : "AM"}`;
}

export function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function toCoaches(data: CoachSelectRow[]): Coach[] {
  return (data ?? []).map((c) => ({
    id: c.id,
    full_name: c.profiles?.full_name ?? "Unknown",
    email: c.profiles?.email,
  }));
}

export function toClassOptions(data: ClassOptionRow[]): ClassOption[] {
  return (data ?? []).map((c) => ({
    id: c.id,
    title: c.title,
    day_of_week: c.day_of_week,
    start_time: c.start_time,
    student_count: (c.student_class_enrolments ?? []).filter(
      (e) => e.is_active
    ).length,
  }));
}
