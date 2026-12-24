
import { checkMarkableDate, type MarkableCheck } from "@/lib/attendanceWindow";
import type { DayOfWeek } from "@/lib/lessonDates";

export type DbStatus =
  | "present"
  | "absent"
  | "cancelled_rain"
  | "cancelled_coach"
  | "trial_paid"
  | "trial_free"
  | "holiday";

export const STATUS_LABEL: Record<DbStatus, string> = {
  present: "Present",
  absent: "Absent",
  cancelled_rain: "Cancelled (rain)",
  cancelled_coach: "Cancelled (coach)",
  trial_paid: "Trial (paid)",
  trial_free: "Trial (free)",
  holiday: "Public holiday",
};

export type RosterKind = "enrolled" | "trial" | "makeup";

export function optionsForKind(kind: RosterKind): DbStatus[] {
  const base: DbStatus[] = ["present", "absent", "cancelled_rain", "cancelled_coach"];
  if (kind === "trial") return [...base, "trial_paid", "trial_free", "holiday"];
  return [...base, "holiday"];
}

export const SET_ALL_OPTIONS: DbStatus[] = ["present", "absent", "cancelled_rain", "cancelled_coach", "holiday"];

export type RowState = { studentId: string; kind: RosterKind; prev: DbStatus | null; next: DbStatus | null };

export function holidayTransitions(rows: readonly RowState[]): number {
  return rows.filter((r) => r.next === "holiday" && r.prev !== "holiday").length;
}

export function lessonMarkability(opts: {
  date: string;
  today: string;
  classDayOfWeek: DayOfWeek;
  classTitle: string;
  sessionExists: boolean;
  windowFloor: string | null;
}): MarkableCheck {
  return checkMarkableDate({
    date: opts.date,
    today: opts.today,
    classDayOfWeek: opts.classDayOfWeek,
    classTitle: opts.classTitle,
    sessionExists: opts.sessionExists,
    windowFloor: opts.windowFloor,
    reader: "admin",
  });
}

export function rowEditable(hasRow: boolean, newRowsAllowed: boolean): boolean {
  return hasRow || newRowsAllowed;
}

export function capitalise(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}
