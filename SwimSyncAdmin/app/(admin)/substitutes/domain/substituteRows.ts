import { classChoices, type ClassChoice } from "@/lib/classChoices";
import { toSgDate, type DayOfWeek } from "@/lib/lessonDates";
import type { PickerClassRow, PickerCoachRow } from "../dao/substitutes.repo";


export type ClassRow = {
  id: string;
  title: string;
  day_of_week: DayOfWeek;
  start_time: string;
  coach_id: string;
  coach_name: string;
  is_active: boolean;
};

export type Coach = { id: string; name: string; disabledOn?: string };

export function mapClasses(rows: PickerClassRow[]): ClassRow[] {
  return rows.map((c) => {
    const coach = Array.isArray(c.coaches) ? c.coaches[0] : c.coaches;
    const prof = Array.isArray(coach?.profiles) ? coach.profiles[0] : coach?.profiles;
    return {
      id: c.id,
      title: c.title,
      day_of_week: c.day_of_week,
      start_time: c.start_time,
      coach_id: c.coach_id,
      coach_name: prof?.full_name ?? "Unknown coach",
      is_active: c.is_active,
    };
  });
}

export function substituteChoices(classes: ClassRow[]): ClassChoice[] {
  return classChoices(classes.map(c => ({ ...c, title: c.is_active ? c.title : `${c.title} (retired)` })));
}

export function mapCoaches(rows: PickerCoachRow[]): Coach[] {
  return rows.map((c) => {
    const prof = Array.isArray(c.profiles) ? c.profiles[0] : c.profiles;
    return { id: c.id, name: prof?.full_name ?? "Unknown coach", disabledOn: c.disabled_at ? toSgDate(c.disabled_at) : undefined };
  });
}
