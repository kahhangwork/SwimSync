import { loadAttendance } from "@/lib/bookingAttendance.repo";
import { isDayOfWeek } from "@/lib/tableSort";
import { readTableRows } from "@/lib/readTableRows";
import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

export type CategorySelectRow = DataOf<typeof loadCategories>[number];
export type TrialRateRow = DataOf<typeof loadTrialRates>[number];
export type TrialBookingRow = RlsNullable<DataOf<typeof loadBookings>[number], "students" | "classes">;
export type AttendanceSelectRow = RlsNullable<DataOf<typeof loadAttendance>[number], "lesson_sessions">;
export type StudentSelectRow = DataOf<typeof loadStudents>[number];

export function getAuthUser() {
  return supabase.auth.getUser();
}

export function profileTenant(userId: string) {
  return supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", userId)
    .maybeSingle();
}

function incomplete(): never {
  throw new Error("Incomplete trial details. Please try again.");
}

export function checkedId(value: unknown) {
  if (typeof value !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)) incomplete();
  return value;
}

function calendarDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return year > 0 && day > 0 && day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

const birthday = (value: unknown) => value === null || calendarDate(value);

export async function readTrialList<Row>(load: () => Promise<Row[]>) {
  try {
    return { data: await load(), error: null };
  } catch (cause) {
    return { data: null, error: { message: (cause instanceof Error && cause.message.trim()) || "Could not load trials." } };
  }
}

async function forStudents<Row extends { id: string; student_id: string }>(
  studentIds: string[], load: (batch: string[]) => Promise<Row[]>,
) {
  const ids = [...new Set(studentIds.map(checkedId))];
  const seen = new Set<string>();
  const rows: Row[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    for (const row of await load(batch)) {
      if (!batch.includes(row.student_id) || seen.has(row.id)) incomplete();
      seen.add(row.id);
      rows.push(row);
    }
  }
  return rows;
}

export function loadActiveClasses() {
  return readTrialList(() => readTableRows((from, to) => supabase.from("classes")
    .select("id, title, day_of_week, start_time", { count: "exact" })
    .eq("is_active", true).order("title").order("id").range(from, to), row => {
    if (typeof row.title !== "string" || !isDayOfWeek(row.day_of_week) || typeof row.start_time !== "string") incomplete();
    return checkedId(row.id);
  }));
}

export function loadCategories() {
  return readTrialList(() => readTableRows((from, to) => supabase.from("class_categories")
    .select("id, name", { count: "exact" }).order("name").order("id").range(from, to), row => {
    if (typeof row.name !== "string") incomplete();
    return checkedId(row.id);
  }));
}

export function loadTrialRates() {
  return readTrialList(async () => {
    const rows = await readTableRows((from, to) => supabase.from("trial_rates")
      .select("id, category_id, rate, effective_from", { count: "exact" })
      .order("effective_from", { ascending: false }).order("id").range(from, to), row => {
      checkedId(row.category_id);
      if (!Number.isFinite(row.rate) || row.rate < 0 || !calendarDate(row.effective_from)) incomplete();
      return checkedId(row.id);
    });
    return rows.map(({ category_id, rate, effective_from }) => ({ category_id, rate, effective_from }));
  });
}

export function loadBookings() {
  return readTrialList(() => readTableRows((from, to) => supabase.from("trial_bookings")
    .select("id, session_date, student_id, class_id, students(full_name, date_of_birth), classes(title, colour)", { count: "exact" })
    .is("cancelled_at", null).order("session_date").order("id").range(from, to), row => {
    checkedId(row.student_id);
    checkedId(row.class_id);
    if (!calendarDate(row.session_date) ||
      (row.students !== null && (typeof row.students?.full_name !== "string" || !birthday(row.students.date_of_birth))) ||
      (row.classes !== null && (typeof row.classes?.title !== "string" ||
        (row.classes.colour !== null && typeof row.classes.colour !== "string")))) incomplete();
    return checkedId(row.id);
  }));
}

export { loadAttendance };

export function loadStudents() {
  return readTrialList(async () => {
    const students = await readTableRows((from, to) => supabase.from("students")
      .select("id, full_name, date_of_birth, is_active", { count: "exact" })
      .order("full_name").order("id").range(from, to), row => {
      if (typeof row.is_active !== "boolean" || typeof row.full_name !== "string" || !birthday(row.date_of_birth)) incomplete();
      return checkedId(row.id);
    });
    const enrolments = await forStudents(students.map(s => s.id), batch =>
      readTableRows((from, to) => supabase.from("student_class_enrolments")
        .select("id, student_id, is_active", { count: "exact" })
        .in("student_id", batch).eq("is_active", true).order("id").range(from, to), row => {
        if (row.is_active !== true) incomplete();
        return checkedId(row.id);
      }));
    const byStudent = new Map<string, { is_active: boolean }[]>();
    for (const { student_id, is_active } of enrolments) {
      const list = byStudent.get(student_id) ?? [];
      list.push({ is_active });
      byStudent.set(student_id, list);
    }
    return students.map(s => ({ ...s, student_class_enrolments: byStudent.get(s.id) ?? [] }));
  });
}

export function loadFutureLiveTrial(studentId: string, todaySg: string) {
  return supabase
    .from("trial_bookings")
    .select("session_date")
    .eq("student_id", studentId)
    .is("cancelled_at", null)
    .gte("session_date", todaySg)
    .order("session_date")
    .limit(1);
}
