import { dayOfWeekOrder } from "@/lib/tableSort";
import type { ClassRow } from "../types";
import type { ClassSelectRow } from "../dao/classes.repo";

export function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function mapClassRow(c: ClassSelectRow): ClassRow {
  return {
    id: c.id,
    coach_id: c.coach_id,
    title: c.title,
    coach_name: c.coaches?.profiles?.full_name ?? "—",
    day_of_week: c.day_of_week,
    start_time: c.start_time,
    end_time: c.end_time,
    location_name: c.locations?.name ?? "—",
    location_id: c.location_id,
    price_per_lesson: Number(c.price_per_lesson),
    category_id: c.category_id ?? null,
    capacity: c.capacity ?? null,
    category_default_capacity: c.class_categories?.default_capacity ?? null,
    colour: c.colour ?? null,
    student_count: (c.student_class_enrolments ?? []).filter(
      (e) => e.is_active
    ).length,
    is_active: c.is_active !== false,
    deactivated_at: c.deactivated_at ?? null,
  };
}

export function filterClasses(
  classes: ClassRow[],
  opts: { search: string; locationFilter: string; showRetired: boolean }
): ClassRow[] {
  const { search, locationFilter, showRetired } = opts;
  const locationFilterActive =
    locationFilter !== "" && classes.some((c) => c.location_id === locationFilter);
  const q = search.toLowerCase();
  return classes.filter(
    (c) =>
      (showRetired || c.is_active) &&
      (!locationFilterActive || c.location_id === locationFilter) &&
      (c.title.toLowerCase().includes(q) || c.coach_name.toLowerCase().includes(q))
  );
}

export const classSortAccessors = {
  day_of_week: (c: ClassRow) => dayOfWeekOrder(c.day_of_week),
  student_count: (c: ClassRow) => c.student_count,
};

export function shadowRateWarning(
  shadowRateFrom: string | null,
  startsOn: string
): "none" | "late" | null {
  if (!shadowRateFrom) return "none";
  if (shadowRateFrom <= startsOn) return null;
  return "late";
}

export function countActiveRetired(classes: ClassRow[]): {
  active: number;
  retired: number;
} {
  const active = classes.filter((c) => c.is_active).length;
  return { active, retired: classes.length - active };
}
