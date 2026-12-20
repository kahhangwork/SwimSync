import type { CsvColumn } from "@/lib/csv";
import type { CreditNoteRow } from "../types";

export function creditNoteStatusLabel(status: string): string {
  if (status === "applied") return "Applied";
  if (status === "reversed") return "Reversed";
  return "Available";
}

export const CREDIT_NOTE_CSV_COLUMNS: CsvColumn<CreditNoteRow>[] = [
  { header: "Reference", value: (r) => r.reference_number },
  { header: "Student", value: (r) => r.student_name },
  { header: "Parent", value: (r) => r.parent_name },
  { header: "Amount", value: (r) => r.amount },
  { header: "Reason", value: (r) => r.reason },
  { header: "Linked Invoice", value: (r) => r.linked_invoice_id },
  { header: "Date", value: (r) => r.created_at },
  { header: "Status", value: (r) => creditNoteStatusLabel(r.status) },
  { header: "Emailed", value: (r) => (r.email_sent_at ? "yes" : "no") },
];

export function resendReasonLabel(reason: string): string {
  switch (reason) {
    case "already-applied":
      return "That credit has already been used on an invoice.";
    case "invoice-line-already-emailed":
      return "This lesson's credit was already emailed.";
    case "no-snapshot":
      return "That credit note is missing its invoice details.";
    case "tenant suspended":
      return "This business is suspended, so no email was sent.";
    case "not allowed":
      return "You do not administer this business.";
    default:
      return reason;
  }
}
