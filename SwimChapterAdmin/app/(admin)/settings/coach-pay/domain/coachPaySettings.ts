import type { SettingsSpec } from "@/components/settings/useSettingsForm";
import { formatSgDate, previousBillingMonth } from "@/lib/lessonDates";
import { loadCoachPaySettings, saveCoachPaySettings } from "../dao/coachPaySettings.repo";
import type { CoachPaySettings } from "../types";

export const COACHES_ASKED_FROM = "2027-01-01";

function check({ wage_run_day: day }: CoachPaySettings): string | null {
  return day !== null && Number.isInteger(day) && day >= 1 && day <= 28
    ? null
    : "Enter the pay day as a whole number from 1 to 28.";
}

const describe: { [K in keyof CoachPaySettings]: (value: CoachPaySettings[K]) => string } = {
  rain_pays_coach: (on) => (on ? "On" : "Off"),
  wage_run_day: (day) => (day === null ? "None" : `Day ${day} of the month`),
};

export const coachPaySettings: SettingsSpec<CoachPaySettings> = {
  id: "coach-pay",
  area: "wages",
  labels: {
    rain_pays_coach: "Pay for lessons cancelled by rain",
    wage_run_day: "Pay day",
  },
  groups: [["wage_run_day"]],
  check,
  describe: (key, value) => describe[key](value),
  load: loadCoachPaySettings,
  save: saveCoachPaySettings,
};

export function coachPayExample(values: CoachPaySettings, today: string): string | null {
  const month = previousBillingMonth(today);
  if (check(values) || !month) return null;
  const earned = formatSgDate(`${month}-01`, { month: "long" });
  const due = formatSgDate(`${today.slice(0, 7)}-${String(values.wage_run_day).padStart(2, "0")}`, { day: "numeric", month: "short" });
  const pay = `${earned} pay is due on ${due}.`;
  if (today >= COACHES_ASKED_FROM) return pay;
  return `${pay} A lesson cancelled by rain pays the coach ${values.rain_pays_coach ? "as normal" : "nothing"}.`;
}
