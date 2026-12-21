import type { Rpc } from "@/lib/database.overrides";
import { supabase } from "@/lib/supabase";
import { checkServerPage, type ServerPage, type TableChoice } from "@/lib/tableQuery";
import { ENTITY_TYPES } from "../constants";
import type { AuditRow, HistoryColumn, HistoryQuery, HistoryScope } from "../types";

function incomplete(): never {
  throw new Error("Incomplete history response");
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

function timestamp(value: unknown) {
  if (typeof value !== "string") return false;
  const match = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  return !!match && calendarDate(match[1]) && Number.isFinite(Date.parse(value));
}

type Args = Required<Rpc<"history_table">["Args"]>;

async function read<Row>(query: HistoryQuery, column: HistoryColumn | "", scope: HistoryScope) {
  const { entityFilter, dateFrom, dateTo } = scope;
  if ((entityFilter !== "All" && !ENTITY_TYPES.includes(entityFilter)) ||
    (dateFrom !== "" && !calendarDate(dateFrom)) || (dateTo !== "" && !calendarDate(dateTo))) {
    throw new Error("Invalid history filters.");
  }
  const args = {
    p_query: query, p_column: column, p_entity: entityFilter,
    ...(dateFrom && { p_from: dateFrom }), ...(dateTo && { p_to: dateTo }),
  } satisfies Omit<Args, "p_from" | "p_to"> & Partial<Pick<Args, "p_from" | "p_to">>;
  const { data, error } = await supabase.rpc("history_table", args);
  if (error) throw Object.assign(new Error(error.message?.trim() || "Could not load history."), { code: error.code });
  const page = data as ServerPage<Row>;
  checkServerPage(page, query.offset, query.limit);
  if (!/^[a-f0-9]{64}$/.test(page.revision) || (column !== "change" && page.total > page.scopeTotal)) incomplete();
  return page;
}

export async function fetchHistoryPage(query: HistoryQuery, scope: HistoryScope) {
  const page = await read<AuditRow>(query, "", scope);
  const seen = new Set<string>();
  for (const row of page.rows) {
    if (!row || !uuid(row.id) || seen.has(row.id) || !timestamp(row.created_at) ||
      (row.actor_id !== null && !uuid(row.actor_id)) ||
      (row.actor_name !== null && typeof row.actor_name !== "string") ||
      !uuid(row.entity_id) || typeof row.entity_type !== "string" || typeof row.action !== "string" ||
      row.old_value === undefined || row.new_value === undefined) incomplete();
    seen.add(row.id);
  }
  return page;
}

function validChoice(column: HistoryColumn, value: unknown) {
  if (column === "actor") return value === null || uuid(value);
  if (column === "created_at") return calendarDate(value);
  return typeof value === "string";
}

export async function fetchHistoryChoices(query: HistoryQuery, column: HistoryColumn, scope: HistoryScope) {
  const page = await read<TableChoice>(query, column, scope);
  const seen = new Set<string | null>();
  for (const row of page.rows) {
    if (!row || typeof row.label !== "string" || seen.has(row.value) || !validChoice(column, row.value)) incomplete();
    seen.add(row.value);
  }
  return page;
}
