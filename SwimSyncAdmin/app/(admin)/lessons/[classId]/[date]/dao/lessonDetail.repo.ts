import { isDayOfWeek } from "@/lib/tableSort";
import { STATUS_LABELS } from "@/lib/attendanceLabels";
import { readTableRows } from "@/lib/readTableRows";
import { supabase } from "@/lib/supabase";
import type { RlsNullable } from "@/lib/database.overrides";
import type { LessonReviewEvent } from "../types";
import { reviewHistoryPage } from "./lessonDetail.rpc";

export { fetchMarkableFloor } from "@/lib/markableFloor";

function incomplete(): never {
  throw new Error("Incomplete lesson details. Please try again.");
}

function validId(id: unknown) {
  return typeof id === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);
}

function checkedId(id: string) {
  if (!validId(id)) incomplete();
  return id;
}

function knownStatus(status: unknown) {
  return typeof status === "string" && Object.prototype.hasOwnProperty.call(STATUS_LABELS, status);
}

function timestamp(value: unknown) {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match || !Number.isFinite(Date.parse(value))) return false;
  const [, year, month, day] = match.map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return year > 0 && day > 0 && day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

async function readList<T>(load: () => Promise<T[]>) {
  try {
    return { data: await load(), error: null };
  } catch (cause) {
    return { data: null, error: { message: (cause instanceof Error && cause.message.trim()) || "Could not load lesson details." } };
  }
}

function rosterId(row: { id: string; student_id: string; students: { full_name: string } | null }) {
  if (!validId(row.student_id) || (row.students !== null && typeof row.students?.full_name !== "string")) incomplete();
  return checkedId(row.id);
}

async function enrolments(classId: string) {
  const rows = await readTableRows((from, to) => supabase
    .from("student_class_enrolments")
    .select("id, student_id, enrolled_at, unenrolled_at, students(full_name)", { count: "exact" })
    .eq("class_id", classId).order("id").range(from, to), row => {
    if (!timestamp(row.enrolled_at) || (row.unenrolled_at !== null && !timestamp(row.unenrolled_at))) incomplete();
    return rosterId(row);
  });
  return rows.map(({ student_id, enrolled_at, unenrolled_at, students }) =>
    ({ student_id, enrolled_at, unenrolled_at, students }));
}

function bookings(table: "trial_bookings" | "makeup_bookings", classId: string, date: string) {
  return readTableRows((from, to) => supabase.from(table)
    .select("id, student_id, students(full_name)", { count: "exact" })
    .eq("class_id", classId).eq("session_date", date).is("cancelled_at", null)
    .order("id").range(from, to), row => rosterId(row));
}

function homeClasses(studentIds: string[]) {
  const scope = new Set(studentIds);
  return readTableRows((from, to) => supabase.from("student_class_enrolments")
    .select("id, student_id, is_active, classes(id, title, category_id, day_of_week, start_time)", { count: "exact" })
    .in("student_id", studentIds).order("id").range(from, to), row => {
    if (!scope.has(row.student_id) || typeof row.is_active !== "boolean" ||
      !validId(row.classes?.id) || !validId(row.classes?.category_id) || typeof row.classes?.title !== "string" ||
      !isDayOfWeek(row.classes.day_of_week) || typeof row.classes.start_time !== "string") incomplete();
    return checkedId(row.id);
  });
}

async function studentPicker() {
  const students = await readTableRows((from, to) => supabase.from("students")
    .select("id, full_name, date_of_birth, is_active", { count: "exact" }).order("full_name").order("id").range(from, to), row => {
    if (typeof row.full_name !== "string" || typeof row.is_active !== "boolean" ||
      (row.date_of_birth !== null && typeof row.date_of_birth !== "string")) incomplete();
    return checkedId(row.id);
  });
  type Home = Pick<Awaited<ReturnType<typeof homeClasses>>[number], "is_active" | "classes">;
  const homes = new Map<string, Home[]>();
  for (let start = 0; start < students.length; start += 400) {
    const group = students.slice(start, start + 400);
    const requests = [];
    for (let i = 0; i < group.length; i += 100) {
      requests.push(homeClasses(group.slice(i, i + 100).map(s => s.id)));
    }
    const batches = await Promise.all(requests);
    for (const { student_id, is_active, classes } of batches.flat()) {
      const list = homes.get(student_id) ?? [];
      list.push({ is_active, classes });
      homes.set(student_id, list);
    }
  }
  return students.map(s => ({ ...s, student_class_enrolments: homes.get(s.id) ?? [] }));
}

export function loadStudentPicker() {
  return readList(studentPicker);
}

export function loadAbsenceNotices(classId: string, date: string) {
  return readList(() => readTableRows((from, to) => supabase.from("absence_notices")
    .select("id, student_id, received_at, source", { count: "exact" })
    .eq("class_id", classId).eq("session_date", date).is("withdrawn_at", null)
    .order("id").range(from, to), row => {
    if (!validId(row.student_id) || !timestamp(row.received_at)) incomplete();
    return checkedId(row.id);
  }));
}

export async function readReviewHistory(school: string, sessionId: string): Promise<LessonReviewEvent[]> {
  const events = await readTableRows((from, to) => reviewHistoryPage(school, sessionId, from, to), event => {
    if (!validId(event.student_id) || !validId(event.actor) || !timestamp(event.recorded_at) ||
      typeof event.reason !== "string" || !event.reason.trim() ||
      !["waive", "reverse", "correct", "confirm_family"].includes(event.operation)) incomplete();
    return [event.student_id, event.operation, event.recorded_at, event.actor].join(":");
  });
  const names = new Map<string, string>();
  const actors = [...new Set(events.map(event => event.actor))];
  for (let i = 0; i < actors.length; i += 100) {
    const batch = actors.slice(i, i + 100);
    const { data, count, error } = await supabase.from("profiles").select("id, full_name", { count: "exact" })
      .eq("tenant_id", school).in("id", batch);
    if (error || !data || data.length !== count) incomplete();
    for (const row of data) {
      if (!batch.includes(row.id) || names.has(row.id)) incomplete();
      if (row.full_name?.trim()) names.set(row.id, row.full_name);
    }
  }
  return events.map(event => ({ ...event, actorName: names.get(event.actor) ?? null }));
}

export function loadMarksNow(sid: string) {
  return readList(() => readTableRows((from, to) => supabase.from("attendance")
    .select("student_id, status, marked_at, marked_by, last_edited_by, marker:profiles!attendance_marked_by_fkey(full_name), editor:profiles!attendance_last_edited_by_fkey(full_name)", { count: "exact" })
    .eq("lesson_session_id", sid).order("student_id").range(from, to), row => {
    if (!knownStatus(row.status) || !timestamp(row.marked_at)) incomplete();
    return checkedId(row.student_id);
  }));
}

export async function loadGuestsNow(classId: string, date: string) {
  const [trials, makeups] = await Promise.all([
    readList(() => bookings("trial_bookings", classId, date)),
    readList(() => bookings("makeup_bookings", classId, date)),
  ]);
  return trials.data && makeups.data ? new Set([...trials.data, ...makeups.data].map((b) => b.id)) : null;
}

export function loadLessonReads(classId: string, date: string) {
  return Promise.all([
    supabase.auth.getSession(),
    supabase
      .from("classes")
      .select("id, title, day_of_week, start_time, end_time, location_id, locations(name), coach_id, category_id, colour, capacity, is_active, deactivated_at, class_categories(default_capacity)")
      .eq("id", classId)
      .maybeSingle(),
    supabase.from("lesson_sessions").select("id, cancelled_at, cancellation_reason").eq("class_id", classId).eq("session_date", date).maybeSingle(),
    readList(() => readTableRows((from, to) => supabase.from("coaches")
      .select("id, disabled_at, profiles(full_name, email)", { count: "exact" }).order("id").range(from, to), row => {
      if (row.profiles !== null && typeof row.profiles?.full_name !== "string") incomplete();
      return checkedId(row.id);
    })),
    readList(() => enrolments(classId)),
    readList(() => bookings("trial_bookings", classId, date)),
    readList(() => bookings("makeup_bookings", classId, date)),
    supabase.rpc("class_coach_terms", { p_class_ids: [classId] }),
    readList(() => readTableRows((from, to) => supabase.from("class_shadow_coaches")
      .select("id, class_id, coach_id, effective_from, effective_to", { count: "exact" })
      .eq("class_id", classId).order("id").range(from, to), row => checkedId(row.id))),
    supabase.from("tenants").select("holiday_extension_days").limit(1).maybeSingle(),
    loadAbsenceNotices(classId, date),
  ]);
}

type LessonReads = Awaited<ReturnType<typeof loadLessonReads>>;
type DataAt<I extends 1 | 3 | 4 | 5> = NonNullable<LessonReads[I]["data"]>;
export type ClassReadRow = RlsNullable<DataAt<1>, "locations" | "class_categories">;
export type MarkNowRow = RlsNullable<NonNullable<Awaited<ReturnType<typeof loadMarksNow>>["data"]>[number], "marker" | "editor">;
export type NoticeReadRow = NonNullable<Awaited<ReturnType<typeof loadAbsenceNotices>>["data"]>[number];
export type CoachReadRow = RlsNullable<DataAt<3>[number], "profiles">;
export type EnrolmentReadRow = RlsNullable<DataAt<4>[number], "students">;
export type GuestReadRow = RlsNullable<DataAt<5>[number], "students">;
type KidSelected = Awaited<ReturnType<typeof studentPicker>>[number];
type KidEnrolment = KidSelected["student_class_enrolments"][number];
export type KidReadRow = Omit<KidSelected, "student_class_enrolments"> & {
  student_class_enrolments: RlsNullable<KidEnrolment, "classes">[];
};

export function loadSessionReads(sid: string) {
  return Promise.all([
    readList(() => readTableRows((from, to) => supabase.from("attendance")
      .select("student_id, status, marked_at, marked_by, last_edited_by, marker:profiles!attendance_marked_by_fkey(full_name), editor:profiles!attendance_last_edited_by_fkey(full_name)", { count: "exact" }).eq("lesson_session_id", sid)
      .order("student_id").range(from, to), row => {
      if (!knownStatus(row.status) || !timestamp(row.marked_at)) incomplete();
      return checkedId(row.student_id);
    })),
    readList(() => readTableRows((from, to) => supabase.from("session_coaches")
      .select("id, lesson_session_id, coach_id", { count: "exact" }).eq("lesson_session_id", sid)
      .order("id").range(from, to), row => checkedId(row.id))),
    readList(() => readTableRows((from, to) => supabase.from("session_coach_absences")
      .select("lesson_session_id, coach_id", { count: "exact" }).eq("lesson_session_id", sid)
      .order("coach_id").range(from, to), row => checkedId(row.coach_id))),
  ]);
}

export function deleteSessionCoach(subRowId: string) {
  return supabase.from("session_coaches").delete().eq("id", subRowId);
}
