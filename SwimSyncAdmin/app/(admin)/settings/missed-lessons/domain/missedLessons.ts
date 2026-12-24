import type { SettingsSpec } from "@/components/settings/useSettingsForm";
import { formatTime } from "@/lib/utils";
import { readChargeTerms } from "@/lib/chargeTerms.repo";
import { setAbsenceCharging } from "../dao/missedLessons.rpc";
import type { MissedLessonSettings } from "../types";

export const DEFAULT_NOTICE_HOURS = 4;
const MAX_HOURS = 168;
const EXAMPLE_START = 17;
const CHANGED = { message: "someone else just changed it. Reload the page and check it first" };

export const hoursText = (n: number) => `${n} ${n === 1 ? "hour" : "hours"}`;

export function check({ notice_hours: hours }: MissedLessonSettings): string | null {
  if (!Number.isInteger(hours) || hours! < 1 || hours! > MAX_HOURS) return `Enter the notice as a whole number of hours from 1 to ${MAX_HOURS}.`;
  return null;
}

async function load(tenantId: string) {
  const { data, error } = await readChargeTerms(tenantId);
  if (error) return { data: null, error };
  return { data: { enabled: data?.enabled ?? false, notice_hours: data?.notice_hours ?? DEFAULT_NOTICE_HOURS }, error: null };
}

async function save(tenantId: string, patch: Partial<MissedLessonSettings>, seen: Partial<MissedLessonSettings>) {
  const last = await readChargeTerms(tenantId);
  if (last.error) return { data: null, error: last.error, status: last.status };
  const now = { enabled: last.data?.enabled ?? false, notice_hours: last.data?.notice_hours ?? DEFAULT_NOTICE_HOURS };
  if (now.enabled !== seen.enabled || now.notice_hours !== seen.notice_hours) return { data: null, error: CHANGED };
  const next = { ...now, ...patch } as { enabled: boolean; notice_hours: number };
  const { error, status } = await setAbsenceCharging(tenantId, next.enabled, next.notice_hours, last.data?.id ?? null);
  if (error) return { data: null, error: error.code === "AB001" ? CHANGED : error, status };
  return { data: next, error: null, status };
}

export const missedLessonSettings: SettingsSpec<MissedLessonSettings> = {
  id: "missed-lessons",
  area: "billing",
  alsoNeeds: "packages",
  labels: { enabled: "Charge for missed lessons", notice_hours: "Notice needed" },
  groups: [["enabled", "notice_hours"]],
  check,
  describe: (key, value) => (key === "enabled" ? (value ? "On" : "Off") : hoursText(Number(value))),
  load,
  save,
};

export function deadlineText(hours: number): string {
  const minutesBack = EXAMPLE_START - hours;
  const daysBack = Math.ceil(-minutesBack / 24);
  const time = formatTime(`${((minutesBack % 24) + 24) % 24}:00`);
  if (daysBack <= 0) return time;
  return daysBack === 1 ? `${time} the day before` : `${time}, ${daysBack} days before`;
}

export function missedLessonsExample(values: MissedLessonSettings): string | null {
  if (check(values)) return null;
  if (!values.enabled) return "Families don't pay for lessons they miss.";
  return `A 5:00 PM lesson needs notice by ${deadlineText(values.notice_hours!)}, or the family pays for it.`;
}
