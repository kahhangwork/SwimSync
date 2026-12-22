import { isPaymentTag } from "@/lib/paymentTag";
import { supabase } from "@/lib/supabase";
import { checkServerPage, type ServerPage, type TableChoice } from "@/lib/tableQuery";
import type { OverviewChild, OverviewColumn, OverviewQuery, OverviewRow, OverviewSummary, Show } from "../types";

const uuid = (value: unknown) =>
  typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
const count = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const amount = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

function incomplete(): never {
  throw new Error("Incomplete overview response");
}

function validSummary(summary: OverviewSummary | undefined) {
  return !!summary && typeof summary.canSeePackages === "boolean" &&
    [summary.owed, summary.overdue, summary.credit, summary.charge].every(amount) &&
    [summary.monthly, summary.package, summary.unlinked].every(count) &&
    (summary.canSeePackages ? count(summary.mismatch) : summary.mismatch === null);
}

async function read<Row>(query: OverviewQuery, column: OverviewColumn | "", show: Show) {
  const { data, error } = await supabase.rpc("overview_table", { p_query: query, p_column: column, p_show: show });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  const page = data as ServerPage<Row> & { summary: OverviewSummary };
  checkServerPage(page, query.offset, query.limit);
  if (!validSummary(page.summary) || !/^[a-f0-9]{64}$/.test(page.revision) ||
    (!column && page.total > page.scopeTotal) ||
    (!page.summary.canSeePackages && (show === "mismatch" || column === "lessons_left" ||
      query.sort.key === "lessons_left" || "lessons_left" in query.filters))) incomplete();
  return page;
}

function validChild(child: OverviewChild, canSeePackages: boolean, show: Show) {
  if (!child || !uuid(child.id) || typeof child.full_name !== "string" || !isPaymentTag(child.tag)) return false;
  if (show === "mismatch" ? child.mismatch !== true : show !== "all" && child.tag !== show) return false;
  if (!canSeePackages) {
    return child.coverage === null && child.lessons_left === null && child.starts_on === null && child.mismatch === null;
  }
  return ["ad_hoc", "package", "mixed"].includes(child.coverage as string) &&
    (child.lessons_left === null || count(child.lessons_left)) &&
    (child.starts_on === null || /^\d{4}-\d{2}-\d{2}$/.test(child.starts_on)) &&
    typeof child.mismatch === "boolean";
}

function validRow(row: OverviewRow, canSeePackages: boolean, show: Show) {
  return !!row && uuid(row.id) && typeof row.parent_name === "string" &&
    (row.email === null || typeof row.email === "string") &&
    [row.owed, row.overdue, row.credit, row.charge].every(amount) && row.overdue <= row.owed && count(row.invoices) &&
    (row.lessons_left === null || (canSeePackages && count(row.lessons_left))) &&
    Array.isArray(row.children) && (show === "all" || row.children.length > 0) &&
    row.children.every(child => validChild(child, canSeePackages, show)) &&
    new Set(row.children.map(child => child.id)).size === row.children.length;
}

export async function fetchOverviewPage(query: OverviewQuery, show: Show) {
  const page = await read<OverviewRow>(query, "", show);
  if (!page.rows.every(row => validRow(row, page.summary.canSeePackages, show)) ||
    new Set(page.rows.map(row => row.id)).size !== page.rows.length) incomplete();
  return page;
}

function validChoice(column: OverviewColumn, value: string | null) {
  switch (column) {
    case "parent_name": return uuid(value);
    case "children": return value === null || uuid(value);
    case "lessons_left": return value === null || /^\d+$/.test(value);
    case "owed":
    case "credit": return value !== null && /^\d+\.\d{2}$/.test(value);
  }
}

export async function fetchOverviewChoices(query: OverviewQuery, column: OverviewColumn, show: Show) {
  const page = await read<TableChoice>(query, column, show);
  if (!page.rows.every(row => row && typeof row.label === "string" && validChoice(column, row.value)) ||
    new Set(page.rows.map(row => row.value)).size !== page.rows.length) incomplete();
  return page;
}
