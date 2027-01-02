import type { SearchQuery } from "@/lib/tableQuery";

export type ProductColumn = "name" | "category_name" | "kind" | "lesson_count" |
  "rate_per_lesson" | "price" | "validity_weeks" | "holder_count";

export type ProductQuery = SearchQuery<ProductColumn, ProductColumn, "name">;

export type Category = {
  id: string;
  name: string;
  class_count: number;
  default_product_id: string | null;
  default_capacity: number | null;
};

export type Product = {
  id: string;
  name: string;
  category_id: string | null;
  category_name: string | null;
  lesson_count: number;
  rate_per_lesson: number;
  validity_weeks: number;
  no_expiry: boolean;
  is_active: boolean;
  holder_count: number;
  single_child: boolean;
};

export type PurchasePanel = "held" | "pending";
export type PurchaseColumn = "parent_name" | "children" | "name" | "reference_number" |
  "remaining" | "start_date" | "expires_on" | "status" | "total_value" | "requested_at";
export type PurchaseQuery = SearchQuery<PurchaseColumn, PurchaseColumn, "all">;
export type PurchaseSummary = { pending: number; superseded: number };
export type PurchaseRecord = Purchase & { refund: LiveRefund | null };

export type Purchase = {
  id: string;
  parent_id: string;
  parent_name: string;
  name: string;
  category_name: string | null;
  lesson_count: number;
  rate_per_lesson: number;
  total_value: number;
  amount_payable: number;
  discount_amount: number;
  value_remaining: number;
  lessons_remaining: number;
  status: string;
  confirmed_at: string | null;
  product_id: string;
  requested_at: string;
  start_date: string | null;
  expires_on: string | null;
  no_expiry: boolean;
  holiday_extension_days: number;
  cancel_extension_days: number;
  manual_extension_days: number;
  reference_number: string | null;
  offered_by: string | null;
  paid_claimed_at: string | null;
  not_received_at: string | null;
  superseded_by: string | null;
  public_token?: string | null;
  children: string[];
  student_id: string | null;
  student_name: string | null;
  carried_over_start: string | null;
  carried_over_lessons: number | null;
};

export type ParentOption = { id: string; name: string };

export type ChildOption = { id: string; name: string };

export type CandidateRow = {
  parent_id: string;
  parent_name: string;
  parent_phone: string | null;
  children: string | null;
  package_name: string | null;
  lessons_left: number | null;
  expires_on: string | null;
  expired_days_ago: number | null;
  original_product_id: string | null;
  suggested_product_id: string | null;
  has_open_offer: boolean;
  student_id: string | null;
  chosenProduct: string;
  chosenStart: string;
  include: boolean;
  previewTotal: number | null;
  previewDiscount: number | null;
  previewPayable: number | null;
};

export type LiveRefund = {
  id: string;
  parent_package_id: string;
  amount: number;
  refunded_on: string;
  note: string | null;
};
