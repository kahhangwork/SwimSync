
import type { Database } from "../_shared/database.overrides.ts";

export type RunTimings = {
  guards: number;
  tally: number;
  invoices: number;
  total: number;
};

export type GenerateOptions = {
  mode?: string;
  force?: boolean;
  billing_month?: string;
  tenant_id?: string;
  requested_by?: string;
  now?: Date;
};

export type CreatedInvoiceItem = {
  student_id: string;
  student_name: string | null;
  session_date: string;
  class_title: string;
  amount: number;
  missed: boolean;
};

export type CreatedInvoice = {
  invoice_id: string;
  parent_id: string;
  tenant_id: string;
  billing_month: string;
  gross: number;
  package: number;
  referral: number;
  credit: number;
  balance_adjustment: number;
  net: number;
  due_date: string;
  items: CreatedInvoiceItem[];
};

export type BlockingLesson = {
  tenant_id: string;
  class_id: string;
  class_title: string;
  session_date: string;
  unmarked_student_count: number;
};

export type UnpricedClass = {
  class_id: string;
  class_title: string;
  day_of_week: string | null;
  start_time: string | null;
  coach_name: string | null;
  first_session_date: string;
  lessons: number;
};

export type UnclaimedStudent = {
  student_id: string;
  student_name: string | null;
  lessons: number;
  earliest_session_date: string;
  latest_session_date: string;
};

export const EARLY_RETURN_KIND = {
  before_run_day: "refusal",
  auto_disabled: "refusal",
  tenant_suspended: "refusal",
  month_not_ended: "refusal",
  already_complete: "refusal",
  tenant_unreadable: "refusal",
  package_mode_unreadable: "refusal",
  missed_lessons_unreadable: "refusal",
  earlier_month_unbilled: "attempt",
  incomplete_attendance: "attempt",
  class_without_price: "attempt",
} as const satisfies Record<string, "attempt" | "refusal">;

export type EarlyReturnStatus = keyof typeof EARLY_RETURN_KIND;

export type EarlyReturn = GenerateResult & { status: EarlyReturnStatus };

export type GenerateResult = {
  billing_month: string;
  status: string;
  tenant_id?: string;
  per_tenant?: GenerateResult[];
  mode?: string;
  forced?: boolean;
  invoices_created?: number;
  classes_still_incomplete?: number;
  parents_deferred?: number;
  earlier_unbilled_month?: string;
  sealed?: boolean;
  blocking?: BlockingLesson[];
  unpriced?: UnpricedClass[];
  unclaimed_billable?: number;
  unclaimed_students?: UnclaimedStudent[];
  message?: string;
  results?: unknown[];
  created?: CreatedInvoice[];
  timings_ms?: RunTimings;
};

export type InvoiceItem = {
  student_id: string;
  lesson_session_id: string;
  attendance_status: Database["public"]["Enums"]["attendance_status"];
  amount: number;
  class_title: string;
  session_date: string;
  student_name: string | null;
  price_class_id: string | null;
};
