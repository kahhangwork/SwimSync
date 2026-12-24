import { supabase } from "@/lib/supabase";
import { checkServerPage, type ServerPage, type TableChoice } from "@/lib/tableQuery";
import { mapInvoiceRow, type MoneyLine } from "../domain/invoiceRows";
import type { InvoiceColumn, InvoiceData, InvoicePage, InvoiceQuery } from "../types";
type Response<Row> = ServerPage<Row> & Pick<InvoicePage, "summary">;

function uuid(value: string) {
  return typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
}

function calendarDate(value: string) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
}

function timestamp(value: string | null) {
  if (typeof value !== "string") return false;
  const match = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.exec(value);
  return !!match && calendarDate(match[1]) && Number.isFinite(Date.parse(value));
}

function amount(value: number) {
  return Number.isFinite(value) && value >= 0 && Number(value.toFixed(2)) === value;
}

function validMoneyLine(line: MoneyLine) {
  return !!line && amount(line.amount) && Number.isSafeInteger(line.invoices) && line.invoices >= 0;
}

function validInvoice(row: InvoiceData) {
  return !!row && uuid(row.id) &&
    typeof row.billing_month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(row.billing_month) &&
    typeof row.reference_number === "string" && row.reference_number.trim() !== "" &&
    typeof row.public_token === "string" && row.public_token.trim() !== "" &&
    [row.gross_amount, row.package_applied, row.referral_discount, row.credit_applied, row.balance_adjustment, row.net_amount]
      .every((value) => amount(value) && value < 100_000_000) &&
    (row.status === "outstanding" || row.status === "paid") &&
    calendarDate(row.due_date) && typeof row.is_overdue === "boolean" &&
    (row.reminded_at === null || timestamp(row.reminded_at)) &&
    (row.paid_claimed_at === null || timestamp(row.paid_claimed_at)) &&
    (row.not_received_at === null || timestamp(row.not_received_at)) &&
    (row.parents === null || row.parents?.profiles === null ||
      (typeof row.parents?.profiles?.full_name === "string" &&
        (row.parents.profiles.phone === null || typeof row.parents.profiles.phone === "string"))) &&
    Array.isArray(row.invoice_items) && row.invoice_items.every((item) =>
      !!item && uuid(item.student_id) && (item.student_name === null || typeof item.student_name === "string") &&
      (item.students === null || typeof item.students?.full_name === "string")) &&
    Array.isArray(row.invoice_due_date_changes) && row.invoice_due_date_changes.every((change) =>
      !!change && calendarDate(change.old_due_date) && calendarDate(change.new_due_date) &&
      timestamp(change.changed_at) && typeof change.reason === "string" &&
      (change.profiles === null || typeof change.profiles?.full_name === "string"));
}

async function fetchPage<Row>(
  query: InvoiceQuery, column: InvoiceColumn | "", valid: (row: Row) => boolean,
) {
  const { data, error } = await supabase.rpc("invoice_table", { p_query: query, p_column: column });
  if (error) throw new Error(error.message);
  const page = data as Response<Row>;
  checkServerPage(page, query.offset, query.limit);
  const summary = page.summary;
  if (!summary || !validMoneyLine(summary.total) || !validMoneyLine(summary.overdue) ||
    !validMoneyLine(summary.claimed) || !page.rows.every(valid)) {
    throw new Error("Incomplete invoice response");
  }
  return page;
}

export async function fetchInvoicePage(query: InvoiceQuery): Promise<InvoicePage> {
  const page = await fetchPage(query, "", validInvoice);
  return { ...page, rows: page.rows.map(mapInvoiceRow) };
}

export async function fetchInvoiceChoices(query: InvoiceQuery, column: InvoiceColumn): Promise<ServerPage<TableChoice>> {
  return fetchPage<TableChoice>(query, column, (row) =>
    !!row && typeof row.label === "string" && (row.value === null || typeof row.value === "string"));
}
