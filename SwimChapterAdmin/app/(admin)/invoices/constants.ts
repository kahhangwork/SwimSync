import { type CsvColumn } from "@/lib/csv";
import type { InvoiceRow } from "./types";

export const DMY: Intl.DateTimeFormatOptions = {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
};

export const INVOICE_CSV_COLUMNS: CsvColumn<InvoiceRow>[] = [
  { header: "Parent", value: (r) => r.parent_name },
  { header: "Students", value: (r) => r.student_names },
  { header: "Month", value: (r) => r.billing_month },
  { header: "Gross", value: (r) => r.gross_amount },
  { header: "Package", value: (r) => r.package_applied },
  { header: "Referral discount", value: (r) => r.referral_discount },
  { header: "Credit", value: (r) => r.credit_applied },
  { header: "Adjustment", value: (r) => r.balance_adjustment },
  { header: "Net", value: (r) => r.net_amount },
  { header: "Due", value: (r) => r.due_date },
  { header: "Status", value: (r) => (r.status === "paid" ? "Paid" : r.is_overdue ? "Overdue" : "Outstanding") },
  { header: "Parent says paid", value: (r) => (r.paid_claimed_at ? "yes" : "") },
  { header: "Reference", value: (r) => r.reference_number },
];

export const STATUS_FILTERS = ["All", "Outstanding", "Overdue", "Claimed", "Paid"];
export const UNPAID = ["Outstanding", "Overdue", "Claimed"];
