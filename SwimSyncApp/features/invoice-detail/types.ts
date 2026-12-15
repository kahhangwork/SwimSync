
export type InvoiceItem = {
  id: string;
  student_name: string;
  class_title: string;
  session_date: string;
  attendance_status: string;
  amount: number;
  funded_by: string | null;
};

export type CreditNoteApplied = {
  id: string;
  reference_number: string;
  amount: number;
  reason: string | null;
};

export type InvoiceDetail = {
  id: string;
  reference_number: string | null;
  billing_month: string;
  gross_amount: number;
  package_applied: number;
  credit_applied: number;
  balance_adjustment: number;
  net_amount: number;
  status: "outstanding" | "paid";
  generated_at: string;
  paid_at: string | null;
  paid_claimed_at: string | null;
  due_date: string;
  is_overdue: boolean;
  items: InvoiceItem[];
  credit_notes: CreditNoteApplied[];
  coach_id: string | null;
  business_name: string;
};
