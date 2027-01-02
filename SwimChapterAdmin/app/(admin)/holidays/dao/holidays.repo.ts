import { readHolidayClasses } from "@/lib/holidayClasses";
import { supabase } from "@/lib/supabase";
import type { Rpc } from "@/lib/database.overrides";
import { storedDayTerm } from "@/lib/longDay";
import { STATUS_LABELS } from "@/lib/attendanceLabels";
import { readTableRows } from "@/lib/readTableRows";
import { checkServerPage, type ServerPage, type TableChoice } from "@/lib/tableQuery";
import type { Holiday, HolidayColumn, HolidayQuery, RecoveryCase } from "../types";

export type { Holiday };

export async function myTenantId(): Promise<string | null> {
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return null;
  const { data } = await supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", user.user.id)
    .single();
  return (data?.tenant_id as string | null) ?? null;
}

function incomplete(): never {
  throw new Error("Incomplete holiday response");
}

function uuid(value: unknown) {
  return typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
}

function calendarDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year === 0 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

async function read<Row>(query: HolidayQuery, column: HolidayColumn | "") {
  const args = { p_query: { ...query, search: storedDayTerm(query.search) }, p_column: column } satisfies Required<Rpc<"holiday_table">["Args"]>;
  const { data, error } = await supabase.rpc("holiday_table", args);
  if (error) throw Object.assign(new Error(error.message?.trim() || "Could not load holidays."), { code: error.code });
  const page = data as ServerPage<Row>;
  checkServerPage(page, query.offset, query.limit);
  if (!/^[a-f0-9]{64}$/.test(page.revision) || page.total > page.scopeTotal) incomplete();
  return page;
}

export async function fetchHolidayPage(query: HolidayQuery) {
  const page = await read<Holiday>(query, "");
  const ids = new Set<string>();
  const dates = new Set<string>();
  for (const row of page.rows) {
    if (!row || !uuid(row.id) || ids.has(row.id) || typeof row.name !== "string" ||
      !calendarDate(row.holiday_date) || dates.has(row.holiday_date) ||
      !Number.isSafeInteger(row.void_count) || row.void_count < 0) incomplete();
    ids.add(row.id);
    dates.add(row.holiday_date);
  }
  return page;
}

export async function fetchHolidayChoices(query: HolidayQuery, column: HolidayColumn, reviewed = false) {
  const page = await read<TableChoice>(query, column);
  const seen = new Set<string>();
  const rows = page.rows.map(row => {
    if (!row || typeof row.label !== "string" || typeof row.value !== "string" || seen.has(row.value)) incomplete();
    seen.add(row.value);
    if (column === "void_count") {
      const count = Number(row.value);
      if (!Number.isSafeInteger(count) || count < 0 || String(count) !== row.value) incomplete();
      if (reviewed) return { value: row.value, label: count === 0 ? "No holiday marks" : `${count} holiday mark${count === 1 ? "" : "s"}` };
      const label = count === 0 ? "Not voided" : `Voided · ${count} attendance record${count === 1 ? "" : "s"}`;
      return { value: row.value, label };
    }
    if (column === "name" ? !uuid(row.value) : !calendarDate(row.value)) incomplete();
    return row;
  });
  return { ...page, rows };
}

export async function markDayHoliday(
  tenant: string,
  date: string
): Promise<{ count: number | null; error: string | null }> {
  const { data, error } = await supabase.rpc("mark_day_holiday", { p_tenant: tenant, p_date: date });
  return { count: (data as number | null) ?? null, error: error?.message ?? null };
}

export type RestoredDay = { restored: number; unsaved: number; invoiced: string[] };

export async function restoreDayHoliday(
  tenant: string,
  date: string
): Promise<{ day: RestoredDay; error: null } | { day: null; error: string }> {
  const { data, error } = await supabase.rpc("restore_day_holiday", { p_tenant: tenant, p_date: date });
  if (error) return { day: null, error: error.message?.trim() || "Could not restore that day." };
  return { day: data as RestoredDay, error: null };
}

export async function fetchHolidayClasses(school: string, date: string) {
  const { data, error } = await supabase.rpc("holiday_class_choices", { p_school: school, p_day: date });
  if (error) throw error;
  return readHolidayClasses(data);
}

export function fetchHolidayRecovery(tenant: string, date: string): Promise<RecoveryCase[]> {
  return readTableRows((from, to) => supabase.rpc("holiday_recovery_cases",
    { p_school: tenant, p_day: date }, { count: "exact" }).range(from, to), row => {
    if (!row || !uuid(row.student_id) || !uuid(row.lesson_session_id) || !uuid(row.class_id) ||
      typeof row.title !== "string" || !row.title.trim() || typeof row.child !== "string" || !row.child.trim() ||
      (row.previous_status !== null && !Object.hasOwn(STATUS_LABELS, row.previous_status))) incomplete();
    return row.lesson_session_id + ":" + row.student_id;
  });
}

export async function insertHoliday(
  tenant: string,
  date: string,
  name: string
): Promise<{ code: string | null; error: string | null }> {
  const { error } = await supabase
    .from("tenant_public_holidays")
    .insert({ tenant_id: tenant, holiday_date: date, name });
  return { code: error?.code ?? null, error: error?.message ?? null };
}

export async function deleteHoliday(id: string): Promise<{ code: string | null; error: string | null }> {
  const { error } = await supabase.from("tenant_public_holidays").delete().eq("id", id);
  return { code: error?.code ?? null, error: error?.message ?? null };
}

export async function upsertHolidays(
  rows: { tenant_id: string; holiday_date: string; name: string }[]
): Promise<{ count: number | null; error: string | null }> {
  const { error, count } = await supabase
    .from("tenant_public_holidays")
    .upsert(rows, { onConflict: "tenant_id,holiday_date", count: "exact" });
  return { count: count ?? null, error: error?.message ?? null };
}

export const checkYear = (school: string) => supabase.rpc("holiday_review_year", { p_school: school });

export const confirmYear = (school: string, year: number) =>
  supabase.rpc("confirm_holiday_year", { p_school: school, p_year: year });
