export type SearchField = "parent" | "student";

export type InvoiceRow = {
  id: string;
  billing_month: string;
  gross_amount: number;
  package_applied: number;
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

export type OrphanLine = UnclaimedStudent & { billing_month: string };

export type PendingDebit = {
  parent_id: string;
  tenant_id: string;
  parent_name: string;
  debit_balance: number;
};
