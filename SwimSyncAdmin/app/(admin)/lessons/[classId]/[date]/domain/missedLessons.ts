import type { Tone } from "@/components/ui/Tag";
import { can, type AdminArea, type Permissions } from "@/lib/permissions";
import { nowMinutesInSg } from "@/lib/timeOfDay";
import { todayInSg } from "@/lib/lessonDates";
import type { RosterRow } from "../types";

export type Decision = { student_id: string; reason: string; deadline: string | null; undone_reason: string | null };

const FREE: Record<string, string> = {
  setting_off: "The charge was not on when notice was due.",
  notice_in_time: "The school was told in time.",
  marked_early: "The coach already knew before notice was due.",
  dated_package: "The family's package has an end date.",
  package_ended: "The family's package is used up, and the child hasn't come to a paid lesson since.",
  trial: "Trials are free to miss.",
  no_parent: "No parent is linked to this child yet.",
  settled_outside: "This lesson was settled outside SwimChapter.",
  lesson_cancelled: "The lesson was cancelled.",
};

export function decisionTag(d: Decision): { tone: Tone; text: string; why: string } {
  if (d.reason === "charged_adhoc") return { tone: "warning", text: "Missed without notice, charged", why: "The family pays for this lesson." };
  if (d.reason === "charged_package") return { tone: "warning", text: "Missed without notice, package lesson used", why: "One lesson came off the family's package." };
  if (d.reason === "undone") return { tone: "neutral", text: "Charge removed", why: d.undone_reason ?? "" };
  return { tone: "neutral", text: "Not charged", why: FREE[d.reason] ?? "" };
}

const AREA_TO_UNDO: Record<string, AdminArea> = { charged_adhoc: "billing", charged_package: "packages" };

export const isCharged = (d: Decision | undefined) => d !== undefined && d.reason in AREA_TO_UNDO;

export const canUndo = (d: Decision | undefined, perms: Permissions) => d !== undefined && isCharged(d) && can(perms, AREA_TO_UNDO[d.reason], "edit");

export const canGiveMessageTime = (row: RosterRow, cancelled: boolean, perms: Permissions, charging: boolean, d: Decision | undefined) =>
  !cancelled && (charging || (d !== undefined && d.reason !== "setting_off")) && can(perms, "operations", "edit") && (row.prev === null || row.prev === "absent");

const pad = (n: number) => String(n).padStart(2, "0");

export function nowForInput(now = new Date()): string {
  const minutes = nowMinutesInSg(now);
  return `${todayInSg(now)}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

export const sgInstant = (local: string) => `${local}:00+08:00`;

export const removesCharge = (d: Decision | undefined, local: string) =>
  isCharged(d) && !!local && !!d!.deadline && Date.parse(sgInstant(local)) <= Date.parse(d!.deadline);
