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

export function narrowsScope(f: {
  statusFilter: string;
  search: string;
  lowOnly: boolean;
  unclaimedOnly: boolean;
  missedOnly: boolean;
}): boolean {
  return (
    f.search.trim() !== "" ||
    f.lowOnly ||
    f.unclaimedOnly ||
    f.missedOnly ||
    f.statusFilter === "Assigned" ||
    f.statusFilter === "Unassigned"
  );
}

export const noStudentsYet = (
  totals: StudentTotals | null,
  columnFilters: boolean,
  f: Parameters<typeof narrowsScope>[0],
): boolean => totals?.all === 0 && !columnFilters && f.statusFilter !== "Inactive" && !narrowsScope(f);
