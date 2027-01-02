
import { capitalizeDay } from "@/lib/utils";
import type { EnrolledClass, StudentRow } from "../types";

export function statusLabel(s: Pick<StudentRow, "is_active" | "assignment_status">): string {
  if (!s.is_active) return "Inactive";
  if (s.assignment_status === "assigned") return "Assigned";
  return "Unassigned";
}

export const classTime = (c: Pick<EnrolledClass, "title" | "day" | "start">) =>
  [c.day ? capitalizeDay(c.day) : c.title, c.start].filter(Boolean).join(" ");

export const isUnclaimed = (s: { parent_id: string | null }) => s.parent_id === null;
