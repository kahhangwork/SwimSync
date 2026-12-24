import type { SettingsSpec } from "@/components/settings/useSettingsForm";
import { fromJson } from "@/lib/database.overrides";
import { loadProgressSettings, setProgressSchedule } from "../dao/progressSettings.rpc";
import type { CoachLoad, ProgressSchedule, ScheduleUnit } from "../types";

const MOST: Record<ScheduleUnit, number> = { week: 52, month: 12 };
const WEEKS_IN_A_MONTH = 365.25 / 12 / 7;

const inWords = (n: number, unit: ScheduleUnit) => `${n} ${n === 1 ? unit : `${unit}s`}`;

function check({ on, every, unit }: ProgressSchedule): string | null {
  if (!on) return null;
  if (every === null) return "Enter how many weeks or months.";
  if (!Number.isInteger(every) || every < 1 || every > MOST[unit]) return "Choose 1 to 52 weeks, or 1 to 12 months.";
  return null;
}

async function load() {
  const { data, error, status } = await loadProgressSettings();
  const row = data?.[0];
  if (error || !row) return { data: null, error, status };
  const now: ProgressSchedule = {
    on: row.update_every !== null,
    every: row.update_every ?? 1,
    unit: row.update_unit === "week" ? "week" : "month",
    coaches: fromJson<CoachLoad[]>(row.coaches, "progress_settings.coaches"),
  };
  return { data: now, error: null, status };
}

async function save(_tenantId: string, patch: Partial<ProgressSchedule>) {
  const { error, status } = await setProgressSchedule(patch.on ? (patch.every ?? null) : null, patch.on ? (patch.unit ?? null) : null);
  return error ? { data: null, error, status } : load();
}

const describe: { [K in keyof ProgressSchedule]: (value: ProgressSchedule[K]) => string } = {
  on: (on) => (on ? "On" : "Off"),
  every: (every) => (every === null ? "None" : String(every)),
  unit: (unit) => (unit === "week" ? "Weeks" : "Months"),
  coaches: (coaches) => String(coaches.length),
};

export const progressSettings: SettingsSpec<ProgressSchedule> = {
  id: "progress",
  area: "operations",
  labels: { on: "Ask coaches for updates", every: "How often", unit: "Weeks or months", coaches: "Coaches" },
  groups: [["on", "every", "unit"]],
  check,
  describe: (key, value) => describe[key](value),
  load,
  save,
};

function coachTitle(fullName: string): string {
  const name = fullName.trim();
  return /^coach\b/i.test(name) ? name : `Coach ${name}`;
}

function pace(children: number, every: number, unit: ScheduleUnit): string {
  const eachWeek = children / (unit === "week" ? every : every * WEEKS_IN_A_MONTH);
  const said = (n: number, per: ScheduleUnit) => `about ${n} ${n === 1 ? "becomes" : "become"} due each ${per}`;
  if (Math.round(eachWeek) >= 1) return said(Math.round(eachWeek), "week");
  const eachMonth = Math.round(eachWeek * WEEKS_IN_A_MONTH);
  return eachMonth >= 1 ? said(eachMonth, "month") : "less than one becomes due each month";
}

export function progressExample(values: ProgressSchedule): string | null {
  if (check(values)) return null;
  if (!values.on || values.every === null) return "The schedule is off, so no child becomes due. Coaches can still write updates.";
  const [busiest] = values.coaches;
  if (!busiest) return `Each child in a class becomes due every ${inWords(values.every, values.unit)}. No coach has children in a class yet.`;
  const children = `${busiest.children} ${busiest.children === 1 ? "child" : "children"}`;
  return `${coachTitle(busiest.name)} has ${children}, so ${pace(busiest.children, values.every, values.unit)}.`;
}
