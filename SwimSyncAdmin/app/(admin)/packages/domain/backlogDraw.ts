import type { SearchQuery, ServerPage } from "@/lib/tableQuery";

export type BacklogColumn = "session_date" | "student_name" | "class_title" | "funding";
export type BacklogQuery = SearchQuery<BacklogColumn, BacklogColumn, "all">;
export type BacklogRecord = BacklogRow & {
  id: string;
  lesson_session_id: string;
  class_id: string;
  start_time: string;
};
export type BacklogPage = ServerPage<BacklogRecord> & { summary: BacklogSummary };
export const initialBacklogQuery: BacklogQuery = {
  search: "", searchField: "all", filters: {}, sort: { key: "session_date", dir: "asc" }, offset: 0, limit: 50,
};

export type BacklogRow = {
  session_date: string;
  student_id: string;
  student_name: string;
  class_title: string;
  funding_package_id: string | null;
  funding_package_name: string | null;
  funds_this: boolean;
};

export type BacklogCounts = {
  total: number;
  thisPackage: number;
  otherPackage: number;
  adhoc: number;
};
export type BacklogSummary = BacklogCounts & { fingerprint: string };

export type BacklogWindow = { after: string | null; through: string | null };
export const WHOLE_PACKAGE: BacklogWindow = { after: null, through: null };

export function summariseBacklog(rows: BacklogRow[]): BacklogCounts {
  let thisPackage = 0;
  let otherPackage = 0;
  let adhoc = 0;
  for (const r of rows) {
    if (r.funds_this) thisPackage += 1;
    else if (r.funding_package_id) otherPackage += 1;
    else adhoc += 1;
  }
  return { total: rows.length, thisPackage, otherPackage, adhoc };
}

export const LESSONS_CHANGED = "The lessons changed. Nothing was drawn. Check again to see the new list.";

const lessons = (n: number) => `${n} lesson${n === 1 ? "" : "s"}`;

export function backlogRowFunding(r: BacklogRow): string {
  if (r.funds_this) return "this package";
  if (r.funding_package_id) return r.funding_package_name ?? "another package";
  return "stays ad-hoc";
}

export function drawResultText(drawn: number): string {
  return drawn === 0
    ? "Nothing was drawn. No package can pay for these lessons, so they stay ad-hoc."
    : `Drew ${lessons(drawn)} from the family's packages.`;
}

export { lessons as lessonCount };
