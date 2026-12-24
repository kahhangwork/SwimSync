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
