import type { AuditDiff } from "./auditDiff";

export function formatWhen(ts: string): string {
  return new Date(ts).toLocaleString("en-SG", {
    timeZone: "Asia/Singapore",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export const KIND_LABEL: Record<AuditDiff["kind"], string> = {
  created: "Created",
  updated: "Changed",
  deleted: "Removed",
  unknown: "—",
};

export const ACTION_LABEL = new Map([
  ["holiday_voided", "Holiday voided"],
  ["holiday_restored", "Holiday restored"],
  ["substitute_assigned", "Substitute assigned"],
  ["substitute_changed", "Substitute changed"],
  ["substitute_removed", "Substitute removed"],
]);
