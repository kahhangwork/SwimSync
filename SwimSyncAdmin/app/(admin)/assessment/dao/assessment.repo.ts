import { checkedId, incomplete, loadLevels, loadProgress, readList, scopedRows } from "@/lib/assessmentReads.repo";
export { loadGradeScale, loadLevels, loadProgress } from "@/lib/assessmentReads.repo";
import { isDayOfWeek } from "@/lib/tableSort";
import { readTableRows } from "@/lib/readTableRows";
import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

export type LevelRow = DataOf<typeof loadLevels>[number];
type ClassSelected = DataOf<typeof loadActiveClasses>[number];
export type ClassRowIn = RlsNullable<
  Omit<ClassSelected, "coaches"> & {
    coaches: RlsNullable<NonNullable<ClassSelected["coaches"]>, "profiles"> | null;
  },
  "locations"
>;
export type EnrolmentRow = RlsNullable<DataOf<typeof loadEnrolments>[number], "students">;
export type ProgressRow = DataOf<typeof loadProgress>[number];

export function loadActiveClasses() {
  return readList(() => readTableRows((from, to) => supabase.from("classes")
    .select("id, title, colour, day_of_week, start_time, is_active, coach_id, location_id, coaches(profiles(full_name)), locations(name)",
      { count: "exact" })
    .eq("is_active", true).order("day_of_week").order("start_time").order("id").range(from, to), row => {
    checkedId(row.coach_id);
    checkedId(row.location_id);
    if (row.is_active !== true || typeof row.title !== "string" || typeof row.start_time !== "string" ||
      !isDayOfWeek(row.day_of_week) || (row.colour !== null && typeof row.colour !== "string") ||
      (row.locations !== null && typeof row.locations?.name !== "string") ||
      (row.coaches !== null && row.coaches?.profiles !== null &&
        typeof row.coaches?.profiles?.full_name !== "string")) incomplete();
    return checkedId(row.id);
  }));
}

export function loadEnrolments(classIds: string[]) {
  return readList(async () => {
    const rows = await scopedRows(classIds, batch =>
      readTableRows((from, to) => supabase.from("student_class_enrolments")
        .select("id, class_id, students(id, full_name, level_id)", { count: "exact" })
        .in("class_id", batch).eq("is_active", true).order("id").range(from, to), row => {
        if (row.students !== null) {
          checkedId(row.students?.id);
          if (typeof row.students?.full_name !== "string") incomplete();
          if (row.students.level_id !== null) checkedId(row.students.level_id);
        }
        return checkedId(row.id);
      }), row => row.class_id);
    if (new Set(rows.map(row => row.id)).size !== rows.length) incomplete();
    return rows.map(({ class_id, students }) => ({ class_id, students }));
  });
}
