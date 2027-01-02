import { fromJson, type Rpc } from "@/lib/database.overrides";
import { ageFromDob, todayInSg } from "@/lib/lessonDates";
import { dayLabel } from "@/lib/progressTimeline";
import type { ProgressChild } from "../types";

type Row = Rpc<"coach_progress_list">["Returns"][number];
type MayBeEmpty = "date_of_birth" | "level_label" | "last_update_on" | "due_on" | "days_late";
export type ChildRow = Omit<Row, MayBeEmpty> & { [K in MayBeEmpty]: Row[K] | null };

type ClassRow = { id: string; title: string; day_of_week: string; start_time: string };

function clock(time: string): string {
  const [h, m] = time.split(":");
  const hour = Number(h);
  return `${hour % 12 || 12}:${m} ${hour >= 12 ? "PM" : "AM"}`;
}

const classLine = (c: ClassRow) =>
  `${c.title}, ${c.day_of_week.charAt(0).toUpperCase()}${c.day_of_week.slice(1, 3)} ${clock(c.start_time)}`;

export function lateTag(daysLate: number | null): ProgressChild["late"] {
  if (daysLate === null || daysLate < 0) return null;
  if (daysLate === 0) return { label: "Due today", tone: "neutral" };
  if (daysLate < 14) return { label: `${daysLate} ${daysLate === 1 ? "day" : "days"} late`, tone: "warning" };
  return { label: `${Math.floor(daysLate / 7)} weeks late`, tone: "warning" };
}

export function toChild(row: ChildRow, today: string = todayInSg()): ProgressChild {
  const classLines = fromJson<ClassRow[]>(row.classes, "coach_progress_list.classes").map(classLine);
  const age = ageFromDob(row.date_of_birth, today);
  return {
    id: row.student_id,
    name: row.full_name,
    firstName: row.full_name.trim().split(/\s+/)[0],
    about: [age === null ? "Age not known" : `Age ${age}`, ...classLines].join(". "),
    level: row.level_label,
    classLines,
    lastUpdate: row.last_update_on ? `Last update ${dayLabel(row.last_update_on, today)}` : "No update yet",
    late: lateTag(row.days_late),
    canWrite: row.can_write,
    needsReview: row.needs_review,
  };
}

export const childCount = (n: number) => `${n} ${n === 1 ? "child" : "children"}`;

export function studentSections(children: readonly ProgressChild[], query: string) {
  const wanted = query.trim().toLowerCase();
  const found = children.filter((c) => c.name.toLowerCase().includes(wanted));
  return {
    split: children.some((c) => c.late),
    due: found.filter((c) => c.late),
    others: found.filter((c) => !c.late),
    nobody: found.length > 0 ? null : wanted ? `No one matches "${query.trim()}"` : "No children in your classes yet",
  };
}
