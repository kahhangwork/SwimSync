import type { Tables } from "@/lib/database.overrides";
import type { SearchQuery, ServerPage } from "@/lib/tableQuery";
import type { outstandingSummary } from "./domain/invoiceRows";

export type InvoiceColumn = "parent_name" | "student_names" | "billing_month" |
  "gross_amount" | "package_applied" | "credit_applied" | "net_amount" | "due_date" | "status";
export type InvoiceQuery = SearchQuery<InvoiceColumn, InvoiceColumn, SearchField>;
export type InvoicePage = ServerPage<InvoiceRow> & { summary: ReturnType<typeof outstandingSummary> };

export type SearchField = "parent" | "student";

export type InvoiceRow = {
  id: string;
  billing_month: string;
  gross_amount: number;
  package_applied: number;
  referral_discount: number;
  credit_applied: number;
  balance_adjustment: number;
  net_amount: number;
  status: string;
  parent_name: string;
  student_names: string;
  reference_number: string;
  public_token: string;
  reminded_at: string | null;
  paid_claimed_at: string | null;
  not_received_at: string | null;
  due_date: string;
  is_overdue: boolean;
  due_date_changes: DueDateChange[];
  wa_number: string | null;
  raw_phone: string | null;
  student_name_list: string[];
};

export type DueDateChange = {
  old_due_date: string;
  new_due_date: string;
  reason: string;
  changed_at: string;
  changed_by_name: string | null;
};

export type UnclaimedStudent = {
  student_id: string;
  student_name: string | null;
  lessons: number;
  earliest_session_date: string;
  latest_session_date: string;
};

export type UnpricedClass = {
  class_id: string;
  class_title: string;
  day_of_week: string | null;
  start_time: string | null;
  coach_name?: string | null;
  first_session_date: string;
  lessons: number;
};

export type OrphanLine = UnclaimedStudent & { billing_month: string };

export type PendingDebit = {
  parent_id: string;
  tenant_id: string;
  parent_name: string;
  debit_balance: number;
};

export type InvoiceData = Pick<Tables<"invoices">,
  "id" | "billing_month" | "gross_amount" | "package_applied" | "referral_discount" | "credit_applied" | "balance_adjustment" |
  "net_amount" | "status" | "reference_number" | "public_token" | "reminded_at" | "paid_claimed_at" | "not_received_at" | "due_date"
> & {
  is_overdue: boolean;
  parents: { profiles: Pick<Tables<"profiles">, "full_name" | "phone"> | null } | null;
  invoice_items: (Pick<Tables<"invoice_items">, "student_id" | "student_name"> & {
    students: Pick<Tables<"students">, "full_name"> | null;
  })[];
  invoice_due_date_changes: (Pick<Tables<"invoice_due_date_changes">,
    "old_due_date" | "new_due_date" | "reason" | "changed_at"> & {
    profiles: Pick<Tables<"profiles">, "full_name"> | null;
  })[];
};
