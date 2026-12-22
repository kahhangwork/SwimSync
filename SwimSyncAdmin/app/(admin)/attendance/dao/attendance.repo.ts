import { supabase } from "@/lib/supabase";
import type { Tables } from "@/lib/database.overrides";

export type MakeupClassRow = Pick<Tables<"classes">, "id" | "title" | "day_of_week" | "start_time" | "category_id" | "is_active" | "colour">;
export type MakeupEnrolRow = Pick<Tables<"student_class_enrolments">, "student_id" | "class_id">;

export async function loadPackageCoverage(ids: string[]): Promise<unknown[]> {
  const { data } = await supabase.rpc("student_package_coverage").in("student_id", ids);
  return data ?? [];
}

async function allRows<Row>(loadRange: (start: number, end: number) =>
  PromiseLike<{ data: Row[] | null; error: unknown }>) {
  const rows: Row[] = [];
  for (;;) {
    const { data, error } = await loadRange(rows.length, rows.length + 999);
    if (error || !data) throw new Error("Could not load make-up data");
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

export async function loadMakeupData() {
  const [classRows, enrolRows] = await Promise.all([
    allRows((start, end) => supabase.from("classes")
      .select("id, title, day_of_week, start_time, category_id, is_active, colour")
      .order("title").order("id").range(start, end)),
    allRows((start, end) => supabase.from("student_class_enrolments")
      .select("student_id, class_id").eq("is_active", true).order("id").range(start, end)),
  ]);
  return { classRows, enrolRows };
}

export async function bookMakeup(opts: {
  classId: string;
  date: string;
  studentId: string;
  homeClassId: string;
}): Promise<string | null> {
  const { error } = await supabase.rpc("book_makeup", {
    p_class_id: opts.classId,
    p_session_date: opts.date,
    p_student_id: opts.studentId,
    p_home_class_id: opts.homeClassId,
  });
  return error?.message ?? null;
}
