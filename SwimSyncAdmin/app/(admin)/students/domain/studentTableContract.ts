import type { StudentCoverage } from "@/lib/packageCoverage";
import type { PaymentTag } from "@/lib/paymentTag";
import type { TablePage, TableQuery } from "@/lib/tableQuery";
import { STATUS_FILTERS } from "../constants";
import type { SearchField, StudentRow } from "../types";
import type { StudentTotals } from "./studentScope";

export const STUDENT_STATUSES = STATUS_FILTERS;

export const STUDENT_SORTS = [
  "full_name", "age", "gender", "date_of_birth", "level_label",
  "parent_name", "status", "class_sort_key", "coach_name", "payment_tag",
] as const;

export const STUDENT_COLUMNS = [...STUDENT_SORTS, "postal", "package", "left", "expires"] as const;

export type StudentColumn = typeof STUDENT_COLUMNS[number];
export type StudentSort = typeof STUDENT_SORTS[number];

export type StudentQuery = TableQuery<StudentColumn, StudentSort> & {
  search: string;
  searchField: SearchField;
  statusFilter: typeof STUDENT_STATUSES[number];
  lowOnly: boolean;
  unclaimedOnly: boolean;
  missedOnly: boolean;
};

export type StudentPage = TablePage<StudentRow & {
  postalCodes: string[];
  coverage: StudentCoverage | null;
  paymentTag: PaymentTag | null;
  missedInARow: number | null;
}> & {
  totals: StudentTotals;
  unclaimedCount: number;
  missedCount: number;
};
