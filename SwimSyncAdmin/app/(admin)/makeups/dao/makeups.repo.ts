import { loadAttendance } from "@/lib/bookingAttendance.repo";
import { isDayOfWeek } from "@/lib/tableSort";
import { readTableRows } from "@/lib/readTableRows";
import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

export type BookingSelectRow = RlsNullable<DataOf<typeof loadBookings>[number], "students" | "classes">;
type StudentSelected = DataOf<typeof loadStudents>[number];
export type StudentSelectRow = Omit<StudentSelected, "student_class_enrolments"> & {
  student_class_enrolments: RlsNullable<StudentSelected["student_class_enrolments"][number], "classes">[];
};
export type OffScheduleRow = DataOf<typeof loadOffScheduleSessions>[number];
export type AttendanceSelectRow = RlsNullable<DataOf<typeof loadAttendance>[number], "lesson_sessions">;
export type ParentLinkRow = DataOf<typeof loadParentLinks>[number];

function incomplete(): never {
  throw new Error("Incomplete make-up details. Please try again.");
}

export function checkedId(value: unknown) {
  if (typeof value !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)) incomplete();
  return value;
}

export function calendarDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return year > 0 && day > 0 && day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

const birthday = (value: unknown) => value === null || calendarDate(value);

export async function readMakeupList<Row>(load: () => Promise<Row[]>) {
  try {
    return { data: await load(), error: null };
  } catch (cause) {
    return { data: null, error: { message: (cause instanceof Error && cause.message.trim()) || "Could not load make-ups." } };
  }
}

export { loadAttendance };

async function forStudents<Row extends { student_id: string }>(
  studentIds: string[], load: (batch: string[]) => Promise<Row[]>,
) {
  const ids = [...new Set(studentIds.map(checkedId))];
  const rows: Row[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    for (const row of await load(batch)) {
      if (!batch.includes(row.student_id)) incomplete();
      rows.push(row);
    }
  }
  return rows;
}

export function loadActiveClasses() {
  return readMakeupList(() => readTableRows((from, to) => supabase.from("classes")
    .select("id, title, day_of_week, start_time, category_id", { count: "exact" })
    .eq("is_active", true).order("title").order("id").range(from, to), row => {
    checkedId(row.category_id);
    if (typeof row.title !== "string" || !isDayOfWeek(row.day_of_week) || typeof row.start_time !== "string") incomplete();
    return checkedId(row.id);
  }));
}

export function loadBookings() {
  return readMakeupList(() => readTableRows((from, to) => supabase.from("makeup_bookings")
    .select("id, session_date, student_id, class_id, students(full_name, date_of_birth), classes!makeup_bookings_class_id_fkey(title, colour)",
      { count: "exact" })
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

export function loadStudents() {
  return readMakeupList(async () => {
    const students = await readTableRows((from, to) => supabase.from("students")
      .select("id, full_name, date_of_birth, is_active", { count: "exact" })
      .eq("is_active", true).order("full_name").order("id").range(from, to), row => {
      if (typeof row.is_active !== "boolean" || typeof row.full_name !== "string" || !birthday(row.date_of_birth)) incomplete();
      return checkedId(row.id);
    });
    const enrolments = await forStudents(students.map(s => s.id), batch =>
      readTableRows((from, to) => supabase.from("student_class_enrolments")
        .select("id, student_id, is_active, classes(id, title, category_id, day_of_week, start_time)", { count: "exact" })
        .in("student_id", batch).eq("is_active", true).order("id").range(from, to), row => {
        if (row.is_active !== true) incomplete();
        if (row.classes !== null) {
          checkedId(row.classes?.id);
          checkedId(row.classes?.category_id);
          if (typeof row.classes?.title !== "string" || !isDayOfWeek(row.classes.day_of_week) ||
            typeof row.classes.start_time !== "string") incomplete();
        }
        return checkedId(row.id);
      }));
    if (new Set(enrolments.map(row => row.id)).size !== enrolments.length) incomplete();
    type Home = Pick<typeof enrolments[number], "is_active" | "classes">;
    const byStudent = new Map<string, Home[]>();
    for (const { student_id, is_active, classes } of enrolments) {
      const list = byStudent.get(student_id) ?? [];
      list.push({ is_active, classes });
      byStudent.set(student_id, list);
    }
    return students.map(s => ({ ...s, student_class_enrolments: byStudent.get(s.id) ?? [] }));
  });
}

export function loadOffScheduleSessions(today: string) {
  return readMakeupList(() => readTableRows((from, to) => supabase.from("lesson_sessions")
    .select("class_id, session_date", { count: "exact" })
    .not("off_schedule_reason", "is", null).gte("session_date", today)
    .order("session_date").order("class_id").range(from, to), row => {
    if (!calendarDate(row.session_date) || row.session_date < today) incomplete();
    return checkedId(row.class_id) + ":" + row.session_date;
  }));
}

export function loadParentLinks(studentIds: string[]) {
  return readMakeupList(() => forStudents(studentIds, batch =>
    readTableRows((from, to) => supabase.from("parent_students")
      .select("parent_id, student_id", { count: "exact" }).in("student_id", batch)
      .order("student_id").order("parent_id").range(from, to),
    row => checkedId(row.student_id) + ":" + checkedId(row.parent_id))));
}

export function loadPackageTerms() {
  return readMakeupList(() => readTableRows((from, to) => supabase.from("parent_packages")
    .select("id, student_id, start_date", { count: "exact" }).eq("status", "active")
    .order("id").range(from, to), row => {
    if (row.student_id !== null) checkedId(row.student_id);
    if (!calendarDate(row.start_date)) incomplete();
    return checkedId(row.id);
  }));
}
