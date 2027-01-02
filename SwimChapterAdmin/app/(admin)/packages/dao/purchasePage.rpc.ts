import { supabase } from "@/lib/supabase";
import { checkServerPage, completeTable, type ServerPage, type TableChoice } from "@/lib/tableQuery";
import { lessonsLeft } from "../constants";
import type { Purchase, PurchaseColumn, PurchasePanel, PurchaseQuery, PurchaseRecord, PurchaseSummary } from "../types";

function uuid(value: unknown) {
  return typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
}

function date(value: unknown) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
}

function timestamp(value: unknown) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function count(value: number) {
  return Number.isSafeInteger(value) && value >= 0;
}

function money(value: number) {
  return Number.isFinite(value) && value >= 0;
}

function validPurchase(row: PurchaseRecord, panel: PurchasePanel, showSuperseded: boolean) {
  if (!row || !uuid(row.id) || !uuid(row.parent_id) || !uuid(row.product_id)) return false;
  const superseded = row.status === "cancelled" && uuid(row.superseded_by);
  if (panel === "pending" ? !(row.status === "pending" || (showSuperseded && superseded))
    : !(row.status === "active" || (row.status === "cancelled" && !superseded))) return false;
  const { refund } = row;
  return typeof row.name === "string" && typeof row.parent_name === "string" &&
    (row.category_name === null || typeof row.category_name === "string") &&
    (row.reference_number === null || typeof row.reference_number === "string") &&
    Array.isArray(row.children) && row.children.every(child => typeof child === "string") &&
    (row.student_id === null ? row.student_name === null : uuid(row.student_id) && typeof row.student_name === "string") &&
    (row.superseded_by === null || superseded) && (row.offered_by === null || uuid(row.offered_by)) &&
    timestamp(row.requested_at) && (row.paid_claimed_at === null || timestamp(row.paid_claimed_at)) &&
    (row.not_received_at === null || timestamp(row.not_received_at)) &&
    typeof row.no_expiry === "boolean" && !(row.no_expiry && row.expires_on) &&
    (row.status !== "active" || !!(row.confirmed_at && row.start_date && (row.no_expiry || row.expires_on))) &&
    (row.confirmed_at === null || timestamp(row.confirmed_at)) &&
    (row.start_date === null || date(row.start_date)) && (row.expires_on === null || date(row.expires_on)) &&
    (row.carried_over_start === null ? row.carried_over_lessons === null :
      date(row.carried_over_start) && row.carried_over_lessons !== null && count(row.carried_over_lessons)) &&
    count(row.manual_extension_days) && count(row.cancel_extension_days) && count(row.holiday_extension_days) &&
    count(row.lesson_count) && row.lesson_count > 0 && count(row.lessons_remaining) &&
    money(row.rate_per_lesson) && row.rate_per_lesson > 0 && money(row.total_value) &&
    money(row.amount_payable) && money(row.discount_amount) && money(row.value_remaining) &&
    row.lessons_remaining === lessonsLeft(row.value_remaining, row.rate_per_lesson) &&
    row.discount_amount <= row.total_value && row.value_remaining <= row.total_value && row.amount_payable <= row.total_value &&
    (refund === null || (!!refund && uuid(refund.id) && refund.parent_package_id === row.id &&
      money(refund.amount) && refund.amount > 0 && date(refund.refunded_on) &&
      (refund.note === null || typeof refund.note === "string")));
}

function validChoice(row: TableChoice, column: PurchaseColumn) {
  if (!row || typeof row.label !== "string") return false;
  const { value } = row;
  switch (column) {
    case "parent_name":
    case "name": return uuid(value);
    case "children": return value === null || uuid(value);
    case "reference_number": return value === null || typeof value === "string";
    case "expires_on": return value === null || value === "no_expiry" || date(value);
    case "start_date": return value === null || date(value);
    case "requested_at": return date(value);
    case "status": return value === "active" || value === "cancelled";
    case "remaining": return typeof value === "string" && /^(?:\d+|value:\d+(?:\.\d+)?)$/.test(value);
    case "total_value": return typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value);
  }
}

async function fetchPage<Row>(
  query: PurchaseQuery, panel: PurchasePanel, column: PurchaseColumn | "", showSuperseded: boolean,
  valid: (row: Row) => boolean, identity: (row: Row) => string | null,
) {
  const { data, error } = await supabase.rpc("package_purchase_table", {
    p_query: query, p_panel: panel, p_column: column, p_show_superseded: showSuperseded,
  });
  if (error) throw new Error(error.message);
  const page = data as ServerPage<Row> & { summary: PurchaseSummary };
  checkServerPage(page, query.offset, query.limit);
  const { summary } = page;
  if (!/^[a-f0-9]{64}$/.test(page.revision) || !summary || !count(summary.pending) || !count(summary.superseded) ||
    (panel === "pending" && page.scopeTotal !== summary.pending) ||
    (!column && page.total > page.scopeTotal + (showSuperseded ? summary.superseded : 0)) ||
    !page.rows.every(valid) || new Set(page.rows.map(identity)).size !== page.rows.length) {
    throw new Error("Incomplete package purchase response");
  }
  return page;
}

export function fetchPurchasePage(query: PurchaseQuery, panel: PurchasePanel, showSuperseded = false) {
  return fetchPage<PurchaseRecord>(query, panel, "", showSuperseded,
    row => validPurchase(row, panel, showSuperseded), row => row.id);
}

export function fetchPurchaseChoices(
  query: PurchaseQuery, column: PurchaseColumn, panel: PurchasePanel, showSuperseded = false,
) {
  return fetchPage<TableChoice>(query, panel, column, showSuperseded,
    row => validChoice(row, column), row => row.value);
}

export function loadAllPending(): Promise<Purchase[]> {
  return completeTable<PurchaseRecord>(async (offset, limit) => {
    const page = await fetchPurchasePage({
      search: "", searchField: "all", filters: {}, sort: { key: "requested_at", dir: "asc" }, offset, limit,
    }, "pending");
    if (page.total !== page.scopeTotal) throw new Error("Incomplete pending purchases");
    return page;
  }, row => row.id, () => true);
}
