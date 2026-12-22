export type StudentScope = "active" | "inactive" | "all";

export function studentScope(statusFilter: string): StudentScope {
  if (statusFilter === "All") return "all";
  return statusFilter === "Inactive" ? "inactive" : "active";
}

export const SCOPE_NOUN: Record<StudentScope, string> = {
  active: "active students",
  inactive: "inactive students",
  all: "students",
};

export type StudentTotals = Record<StudentScope, number>;

type HeadCount = { count: number | null; error: unknown };

export function toTotals(active: HeadCount, inactive: HeadCount): StudentTotals | null {
  if (active.error || inactive.error || active.count === null || inactive.count === null) return null;
  return { active: active.count, inactive: inactive.count, all: active.count + inactive.count };
}

export function narrowsScope(f: {
  statusFilter: string;
  search: string;
  lowOnly: boolean;
  unclaimedOnly: boolean;
}): boolean {
  return (
    f.search.trim() !== "" ||
    f.lowOnly ||
    f.unclaimedOnly ||
    f.statusFilter === "Assigned" ||
    f.statusFilter === "Unassigned"
  );
}

export const noStudentsYet = (
  totals: StudentTotals | null,
  columnFilters: boolean,
  f: Parameters<typeof narrowsScope>[0],
): boolean => totals?.all === 0 && !columnFilters && f.statusFilter !== "Inactive" && !narrowsScope(f);
