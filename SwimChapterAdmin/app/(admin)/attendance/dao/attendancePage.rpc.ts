import { supabase } from "@/lib/supabase";
import { checkServerPage, type ServerPage, type TableChoice } from "@/lib/tableQuery";
import { STATUS_LABELS } from "../constants";
import type { AttendanceColumn, AttendanceQuery, AttendanceRecord } from "../types";

function uuid(value: unknown) {
  return typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
}

function calendarDate(value: unknown) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
}

function status(value: unknown) {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(STATUS_LABELS, value);
}

function validRecord(row: AttendanceRecord) {
  return !!row && uuid(row.id) && uuid(row.student_id) && uuid(row.class_id) && uuid(row.lesson_session_id) &&
    typeof row.student_name === "string" && typeof row.class_title === "string" &&
    calendarDate(row.session_date) && status(row.status) && typeof row.is_cover === "boolean" &&
    (row.main_coach_id === null
      ? row.coach_name === null && !row.is_cover
      : uuid(row.main_coach_id) && typeof row.coach_name === "string") &&
    Array.isArray(row.shadow_coach_ids) && row.shadow_coach_ids.every(uuid) &&
    Array.isArray(row.shadow_coach_names) && row.shadow_coach_names.every((name) => typeof name === "string") &&
    row.shadow_coach_names.length === row.shadow_coach_ids.length &&
    new Set([row.main_coach_id, ...row.shadow_coach_ids]).size === row.shadow_coach_ids.length + 1;
}

function validChoice(row: TableChoice, column: AttendanceColumn) {
  if (!row || typeof row.label !== "string") return false;
  if (column === "session_date") return calendarDate(row.value);
  if (column === "status") return status(row.value);
  return uuid(row.value) || (column === "coach_name" && row.value === null);
}

async function fetchPage<Row>(
  query: AttendanceQuery, column: AttendanceColumn | "",
  valid: (row: Row) => boolean, identity: (row: Row) => string | null,
) {
  const { from, to, ...filters } = query.filters;
  if (from?.[0] && to?.[0] && from[0] > to[0]) {
    throw new Error("Choose an end date on or after the start date.");
  }
  const { data, error } = await supabase.rpc("attendance_table", {
    p_query: { ...query, filters }, p_column: column,
    ...(from?.[0] && { p_from: from[0] }),
    ...(to?.[0] && { p_to: to[0] }),
  });
  if (error) throw new Error(error.message);
  const page = data as ServerPage<Row>;
  checkServerPage(page, query.offset, query.limit);
  if (!/^[a-f0-9]{64}$/.test(page.revision) || (!column && page.total > page.scopeTotal) ||
    !page.rows.every(valid) || new Set(page.rows.map(identity)).size !== page.rows.length) {
    throw new Error("Incomplete attendance response");
  }
  return page;
}

export async function fetchAttendancePage(query: AttendanceQuery): Promise<ServerPage<AttendanceRecord>> {
  return fetchPage(query, "", validRecord, (row) => row.id);
}

export async function fetchAttendanceChoices(
  query: AttendanceQuery, column: AttendanceColumn | "from" | "to",
): Promise<ServerPage<TableChoice>> {
  if (column === "from" || column === "to") throw new Error("Select a data column");
  return fetchPage<TableChoice>(query, column, (row) => validChoice(row, column), (row) => row.value);
}
