import type { CoverageVerdict } from "@/lib/packageCoverage";
import type { PaymentTag } from "@/lib/paymentTag";
import type { SearchQuery } from "@/lib/tableQuery";

export type OverviewColumn = "parent_name" | "owed" | "lessons_left" | "credit" | "children";
export type OverviewQuery = SearchQuery<OverviewColumn, OverviewColumn, "all">;
export type Show = "all" | PaymentTag | "mismatch";

export type OverviewChild = {
  id: string;
  full_name: string;
  tag: PaymentTag;
  coverage: CoverageVerdict | null;
  lessons_left: number | null;
  starts_on: string | null;
  mismatch: boolean | null;
};

export type OverviewRow = {
  id: string;
  parent_name: string;
  email: string | null;
  owed: number;
  overdue: number;
  invoices: number;
  credit: number;
  charge: number;
  lessons_left: number | null;
  children: OverviewChild[];
};

export type OverviewSummary = {
  canSeePackages: boolean;
  owed: number;
  overdue: number;
  credit: number;
  charge: number;
  monthly: number;
  package: number;
  mismatch: number | null;
  unlinked: number;
};
