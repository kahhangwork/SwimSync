import type { CoachClass } from "../types";
import type { CoachClassRow } from "../dao/coachClasses.repo";

export function formatTime(time: string): string {
  const [h, m] = time.split(":");
  const hour = parseInt(h, 10);
  const ampm = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 || 12;
  return `${hour12}:${m} ${ampm}`;
}

export function classesOf(data: CoachClassRow[] | null): CoachClass[] {
  return (data ?? []).map((cls) => ({
    id: cls.id,
    title: cls.title,
    day_of_week: cls.day_of_week,
    start_time: cls.start_time,
    end_time: cls.end_time,
    location_id: cls.location_id,
    location_name: cls.locations?.name ?? "—",
    price_per_lesson: Number(cls.price_per_lesson),
    student_count: (cls.student_class_enrolments ?? []).filter(
      (e) => e.is_active
    ).length,
  }));
}
