import { ENTITY_LABELS } from "../constants";
import type { AuditDiff } from "./auditDiff";

export const entityLabel = (type: string) => ENTITY_LABELS[type] ?? type;

export function whatLabel(label: string): string {
  const at = label.lastIndexOf(" ") + 1;
  return label.slice(0, at) + entityLabel(label.slice(at));
}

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
  ["lesson_change_confirmed", "Lesson change confirmed"],
  ["lesson_waived", "Lesson charge waived"],
  ["lesson_waiver_reversed", "Lesson waiver reversed"],
  ["substitute_assigned", "Substitute assigned"],
  ["substitute_changed", "Substitute changed"],
  ["substitute_removed", "Substitute removed"],
  ["absence_charging_changed", "Missed lesson charges changed"],
  ["absence_charge_undone", "Missed lesson charge undone"],
  ["absence_message_recorded", "Absence message recorded"],
  ["package_end_date_removed", "Package end date removed"],
  ["package_end_date_restored", "Package end date restored"],
  ["referral_invoice_discount_changed", "Referral discount on invoices changed"],
  ["coach_presence_answered", "Coach was there answered"],
]);
