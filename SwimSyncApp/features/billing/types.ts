
export type Tab = "Invoices" | "Packages" | "Credit Notes";

export type Invoice = {
  id: string;
  reference_number: string | null;
  billing_month: string;
  gross_amount: number;
  package_applied: number;
  credit_applied: number;
  net_amount: number;
  status: "outstanding" | "paid";
  paid_claimed_at: string | null;
  due_date: string;
  is_overdue: boolean;
  tenant_id: string;
  business_name: string;
};

export type ParentPackage = {
  id: string;
  name: string;
  business_name: string;
  category_name: string | null;
  lesson_count: number;
  rate_per_lesson: number;
  total_value: number;
  amount_payable: number;
  discount_amount: number;
  status: "pending" | "active" | "cancelled";
  offered_by: string | null;
  expires_on: string | null;
  no_expiry: boolean;
  live_lessons_remaining: number | null;
  live_value_remaining: number | null;
  holiday_extension_days: number;
  cancel_extension_days: number;
  student_id: string | null;
  child_name: string | null;
};

export type ChildOption = { id: string; name: string; tenant_id: string; active: boolean };

export type PackageProduct = {
  id: string;
  tenant_id: string;
  single_child: boolean;
  name: string;
  business_name: string;
  category_name: string | null;
  lesson_count: number;
  rate_per_lesson: number;
  validity_weeks: number;
  no_expiry: boolean;
};

export type CreditNote = {
  id: string;
  reference_number: string;
  amount: number;
  issued_at: string;
  original_status: string;
  corrected_status: string;
  reason: string | null;
  applied_to_invoice_id: string | null;
};


export type Membership = {
  id: string;
  referral_code: string | null;
  referral_code_disabled_at: string | null;
  tenant_id: string;
  business_name: string;
};

export type Referral = {
  tenant_id: string;
  business_name: string;
  referee_first_name: string | null;
  status: string;
};
