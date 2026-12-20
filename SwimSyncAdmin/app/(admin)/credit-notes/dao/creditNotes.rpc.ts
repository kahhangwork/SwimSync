import { supabase } from "@/lib/supabase";

import { checkServerPage, type ServerPage, type TableChoice } from "@/lib/tableQuery";
import type { CreditNoteRow, NoteColumn, NoteQuery } from "../types";

function uuid(value: string) {
  return typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
}

function calendarDate(value: string) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
}

function timestamp(value: string) {
  if (typeof value !== "string") return false;
  const match = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.exec(value);
  return !!match && calendarDate(match[1]) && Number.isFinite(Date.parse(value));
}

function validNote(row: CreditNoteRow) {
  return !!row && uuid(row.id) && uuid(row.student_id) && uuid(row.tenant_id) &&
    typeof row.reference_number === "string" && row.reference_number.trim() !== "" &&
    typeof row.student_name === "string" && typeof row.parent_name === "string" &&
    Number.isFinite(row.amount) && row.amount >= 0 && row.amount < 100_000_000 &&
    Number(row.amount.toFixed(2)) === row.amount &&
    (row.reason === null || typeof row.reason === "string") &&
    (row.linked_invoice_id === null || uuid(row.linked_invoice_id)) &&
    row.applied_to_invoice_id === row.linked_invoice_id &&
    calendarDate(row.created_at) && (row.email_sent_at === null || timestamp(row.email_sent_at)) &&
    ["available", "applied", "reversed"].includes(row.status) &&
    ["SENT", "UNSENT", "SENDING", "RETRYABLE", "MAY_HAVE_SENT"].includes(row.email_state) &&
    typeof row.has_applications === "boolean";
}

async function fetchPage<Row>(
  query: NoteQuery, column: NoteColumn | "", valid: (row: Row) => boolean,
): Promise<ServerPage<Row>> {
  const { data, error } = await supabase.rpc("credit_note_table", { p_query: query, p_column: column });
  if (error) throw new Error(error.message);
  const page = data as ServerPage<Row>;
  checkServerPage(page, query.offset, query.limit);
  if (!page.rows.every(valid)) throw new Error("Incomplete credit note response");
  return page;
}

export function fetchNotes(query: NoteQuery): Promise<ServerPage<CreditNoteRow>> {
  return fetchPage(query, "", validNote);
}

export function fetchNoteChoices(query: NoteQuery, column: NoteColumn): Promise<ServerPage<TableChoice>> {
  return fetchPage<TableChoice>(query, column, (row) =>
    !!row && typeof row.label === "string" && (row.value === null || typeof row.value === "string"));
}

export function studentPackageCoverage(ids: string[]) {
  return supabase.rpc("student_package_coverage").in("student_id", ids);
}

export type VoidCreditNoteArgs = { p_note_id: string; p_reason: string };
export function voidCreditNote(args: VoidCreditNoteArgs) {
  return supabase.rpc("void_credit_note", args);
}

export function resendCreditNoteEmail(creditNoteId: string) {
  return supabase.functions.invoke(
    "credit-note-emails",
    { body: { credit_note_id: creditNoteId } }
  );
}
