import { readTableRows } from "@/lib/readTableRows";
import { supabase } from "@/lib/supabase";
import type { Rpc, TablesInsert } from "@/lib/database.overrides";
import { checkServerPage, type ServerPage, type TableChoice } from "@/lib/tableQuery";
import { DAYS } from "../constants";
import type { ClassColumn, ClassQuery, ClassRecord, ClassSummary } from "../types";

function incomplete(): never {
  throw new Error("Incomplete class response");
}

function uuid(value: unknown) {
  return typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
}

function count(value: number) {
  return Number.isSafeInteger(value) && value >= 0;
}

function capacity(value: number | null) {
  return value === null || (count(value) && value > 0);
}

function time(value: string) {
  return typeof value === "string" && /^(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?|24:00:00)$/.test(value);
}

function validTimestamp(value: string | null) {
  return value === null || (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value) &&
    Number.isFinite(Date.parse(value)));
}

async function read<Row>(query: ClassQuery, column: ClassColumn | "", showRetired: boolean) {
  const args = {
    p_query: query, p_column: column, p_show_retired: showRetired,
  } satisfies Required<Rpc<"class_table">["Args"]>;
  const { data, error } = await supabase.rpc("class_table", args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  const page = data as ServerPage<Row> & { summary: ClassSummary };
  checkServerPage(page, query.offset, query.limit);
  if (!page.summary || !count(page.summary.active) || !count(page.summary.retired) ||
    page.scopeTotal !== page.summary.active + (showRetired ? page.summary.retired : 0) ||
    page.total > page.scopeTotal || !/^[a-f0-9]{64}$/.test(page.revision)) incomplete();
  return page;
}

export async function fetchClassPage(query: ClassQuery, showRetired: boolean) {
  const page = await read<ClassRecord>(query, "", showRetired);
  const seen = new Set<string>();
  let active = 0;
  for (const row of page.rows) {
    if (!row || !uuid(row.id) || seen.has(row.id) || typeof row.title !== "string" ||
      !uuid(row.coach_id) || typeof row.coach_name !== "string" ||
      !uuid(row.location_id) || typeof row.location_name !== "string" ||
      !DAYS.includes(row.day_of_week) || !time(row.start_time) || !time(row.end_time) ||
      (row.price_per_lesson !== null && (!Number.isFinite(row.price_per_lesson) || row.price_per_lesson < 0)) ||
      (row.category_id !== null && !uuid(row.category_id)) ||
      !capacity(row.capacity) || !capacity(row.category_default_capacity) ||
      (row.colour !== null && typeof row.colour !== "string") ||
      !count(row.student_count) || !count(row.trial_count) ||
      typeof row.is_active !== "boolean" || (!showRetired && !row.is_active) ||
      !validTimestamp(row.deactivated_at)) incomplete();
    if (row.is_active) active++;
    seen.add(row.id);
  }
  if (active > page.summary.active || page.rows.length - active > page.summary.retired) incomplete();
  return page;
}

function validChoice(column: ClassColumn, value: string | null) {
  if (typeof value !== "string") return false;
  switch (column) {
    case "title":
    case "coach_name":
    case "location_name": return uuid(value);
    case "day_of_week": return DAYS.some(day => day === value);
    case "start_time": {
      const range = value.split("/");
      return range.length === 2 && range.every(time);
    }
    case "price_per_lesson": return /^\d+(?:\.\d+)?$/.test(value) && Number.isFinite(Number(value));
    case "student_count": return /^\d+$/.test(value) && count(Number(value));
  }
}

export async function fetchClassChoices(query: ClassQuery, column: ClassColumn, showRetired: boolean) {
  const page = await read<TableChoice>(query, column, showRetired);
  const seen = new Set<string | null>();
  for (const row of page.rows) {
    if (!row || typeof row.label !== "string" || !validChoice(column, row.value) || seen.has(row.value)) incomplete();
    seen.add(row.value);
  }
  return page;
}

export function loadCoaches() {
  return supabase.from("coaches").select("id, disabled_at, profiles(full_name, email)");
}

export async function loadShadowRates() {
  try {
    const data = await readTableRows((from, to) => supabase
      .from("coach_rates")
      .select("id, coach_id, effective_from", { count: "exact" })
      .eq("role", "shadow")
      .order("id").range(from, to), row => row.id);
    return { data, error: null };
  } catch (cause) {
    return { data: null, error: { message: cause instanceof Error ? cause.message : "Could not load shadow rates." } };
  }
}

export function loadCategories() {
  return supabase
    .from("class_categories")
    .select("id, name, default_capacity")
    .order("name");
}

export function loadLocations() {
  return supabase
    .from("locations")
    .select("id, name, address, archived_at")
    .order("sort_order")
    .order("name");
}

export function loadEnrolments(from: number, to: number) {
  return supabase
    .from("student_class_enrolments")
    .select(
      "id, class_id, is_active, enrolled_at, student_id, students(full_name, level_id, tenant_levels(label))",
      { count: "exact" }
    )
    .eq("is_active", true)
    .order("id").range(from, to);
}

export function fetchLevels() {
  return supabase
    .from("tenant_levels")
    .select("id, label")
    .order("sort_order")
    .order("label");
}

export { canStillView } from "@/lib/adminAccess.rpc";
export { updateStudentLevel } from "@/lib/studentLevel.repo";

export function loadUpcomingBookings(today: string, from: number, to: number) {
  return supabase
    .from("trial_bookings")
    .select(
      "id, class_id, session_date, student_id, cancelled_at, students(full_name, tenant_levels(label))",
      { count: "exact" }
    )
    .is("cancelled_at", null)
    .gte("session_date", today)
    .order("id").range(from, to);
}

export function loadShadows(classId: string) {
  return supabase
    .from("class_shadow_coaches")
    .select("id, coach_id, effective_from, effective_to")
    .eq("class_id", classId)
    .order("effective_from", { ascending: false });
}

export function countLessons(classId: string) {
  return supabase
    .from("lesson_sessions")
    .select("id", { count: "exact", head: true })
    .eq("class_id", classId);
}

export function insertClass(row: TablesInsert<"classes">) {
  return supabase.from("classes").insert(row);
}

type ClassTimes = Pick<TablesInsert<"classes">, "start_time" | "end_time">;

export function updateClassDetails(
  id: string,
  fields: Pick<TablesInsert<"classes">,
    "title" | "day_of_week" | "location_id" | "category_id" | "capacity" | "colour">,
  move: { to: ClassTimes; seen: ClassTimes } | null
) {
  const query = supabase.from("classes").update({ ...fields, ...move?.to }).eq("id", id);
  return (move ? query.eq("start_time", move.seen.start_time).eq("end_time", move.seen.end_time) : query).select("id");
}
