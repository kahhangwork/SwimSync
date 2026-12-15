import { supabase } from "@/lib/supabase";
import { ilikeContains } from "@/lib/tableSearch";
import type {
  AbsenceRow,
  ClassRateRow,
  ClassShadowRow,
  SubstituteRow,
} from "@/lib/lessonAttribution";
import { ROW_LIMIT } from "../constants";

type Rows<F extends (...args: never[]) => Promise<unknown>> = Awaited<ReturnType<F>>;
export type FilterCoachRow = Rows<typeof loadFilterOptions>["coachRows"][number];
export type FilterClassRow = Rows<typeof loadFilterOptions>["classRows"][number];
export type MakeupClassRow = Rows<typeof loadMakeupData>["classRows"][number];
export type MakeupEnrolRow = Rows<typeof loadMakeupData>["enrolRows"][number];
export type AttendanceSelectRow = NonNullable<Rows<typeof loadAttendanceRows>["data"]>[number];

export async function loadPackageCoverage(): Promise<unknown[]> {
  const { data } = await supabase.rpc("student_package_coverage");
  return data ?? [];
}

export async function loadFilterOptions() {
  const [{ data: coachData, error: coachErr }, { data: classData, error: classErr }] =
    await Promise.all([
      supabase.from("coaches").select("id, profiles(full_name)"),
      supabase.from("classes").select("id, title, is_active").order("title"),
    ]);
  return {
    coachRows: coachData ?? [],
    classRows: classData ?? [],
    error: (coachErr ?? classErr)?.message ?? null,
  };
}

export async function loadMakeupData() {
  const [{ data: cls }, { data: enrol }] = await Promise.all([
    supabase
      .from("classes")
      .select("id, title, day_of_week, category_id, is_active")
      .order("title"),
    supabase
      .from("student_class_enrolments")
      .select("student_id, class_id")
      .eq("is_active", true),
  ]);
  return { classRows: cls ?? [], enrolRows: enrol ?? [] };
}

export async function loadAttendanceRows(opts: {
  dateFrom: string;
  dateTo: string;
  term: string;
}) {
  let query = supabase
    .from("attendance")
    .select(
      "id, status, students!inner(id, full_name), lesson_sessions!inner(id, session_date, classes!inner(id, title))"
    )
    .order("lesson_sessions(session_date)", { ascending: false })
    .order("students(full_name)")
    .limit(ROW_LIMIT);

  if (opts.dateFrom) query = query.gte("lesson_sessions.session_date", opts.dateFrom);
  if (opts.dateTo) query = query.lte("lesson_sessions.session_date", opts.dateTo);
  const term = opts.term.trim();
  if (term) query = query.ilike("students.full_name", ilikeContains(term));

  const { data, error } = await query;
  return { data: data ?? null, error: error?.message ?? null };
}

export async function loadAttributionInputs(classIds: string[]): Promise<{
  subs: SubstituteRow[];
  rates: ClassRateRow[];
  shadows: ClassShadowRow[];
  error: string | null;
}> {
  const [subsRes, ratesRes, shadowsRes] = await Promise.all([
    supabase.from("session_coaches").select("lesson_session_id, coach_id"),
    supabase.rpc("class_coach_terms", { p_class_ids: classIds }),
    supabase.from("class_shadow_coaches").select("class_id, coach_id, effective_from, effective_to"),
  ]);
  const error = (subsRes.error ?? ratesRes.error ?? shadowsRes.error)?.message ?? null;
  return {
    subs: (subsRes.data ?? []) as SubstituteRow[],
    rates: (ratesRes.data ?? []) as ClassRateRow[],
    shadows: (shadowsRes.data ?? []) as ClassShadowRow[],
    error,
  };
}

export async function loadShadowAbsences(
  shadowCoachIds: string[]
): Promise<{ data: AbsenceRow[] | null; error: string | null }> {
  const { data, error } = await supabase
    .from("session_coach_absences")
    .select("lesson_session_id, coach_id")
    .in("coach_id", shadowCoachIds);
  return { data: (data ?? null) as AbsenceRow[] | null, error: error?.message ?? null };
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
