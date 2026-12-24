import type { CoverageLabel } from "@/lib/packageCoverage";
import type { SearchQuery } from "@/lib/tableQuery";

export type QueueColumn = "full_name" | "parent_name" | "payment";
export type QueueQuery = SearchQuery<QueueColumn, QueueColumn, "all">;
export type QueueSummary = { canSeePayment: boolean };

export type Student = {
  id: string;
  full_name: string;
  parent_name: string;
  coverage: CoverageLabel | null;
};

export type Coach = {
  id: string;
  full_name: string;
  email?: string | null;
};

export type ClassOption = {
  id: string;
  title: string;
  day_of_week: string;
  start_time: string;
  student_count: number;
};
