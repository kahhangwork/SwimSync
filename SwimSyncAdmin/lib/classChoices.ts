import { compareValues, dayOfWeekOrder } from "./tableSort";
import { capitalizeDay, formatTime } from "./utils";

export type ClassSlot = {
  id: string;
  title: string;
  day_of_week: string;
  start_time: string;
  coach_name?: string;
};

export type ClassChoice = { id: string; label: string; ambiguous: boolean };

const labelKey = (label: string) => label.normalize().replace(/\p{Default_Ignorable_Code_Point}/gu, "").trim().replace(/\s+/g, " ").toLowerCase();

function repeatedKeys(labels: string[]) {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const key of labels.map(labelKey)) {
    if (seen.has(key)) repeated.add(key);
    seen.add(key);
  }
  return repeated;
}

export function classChoices(classes: readonly ClassSlot[]): ClassChoice[] {
  const sorted = [...classes].sort((a, b) =>
    compareValues(a.title, b.title) ||
    (dayOfWeekOrder(a.day_of_week) ?? 7) - (dayOfWeekOrder(b.day_of_week) ?? 7) ||
    compareValues(a.start_time, b.start_time) ||
    a.id.localeCompare(b.id));
  const extend = (labels: string[], detail: (c: ClassSlot) => string | undefined) => {
    const repeated = repeatedKeys(labels);
    return labels.map((label, i) => {
      const extra = repeated.has(labelKey(label)) && detail(sorted[i]);
      return extra ? `${label} · ${extra}` : label;
    });
  };
  const scheduled = extend(sorted.map(c => c.title), c => `${capitalizeDay(c.day_of_week)} ${formatTime(c.start_time)}`);
  const labels = extend(scheduled, c => c.coach_name);
  const ambiguous = repeatedKeys(labels);
  return sorted.map((c, i) => ({ id: c.id, label: labels[i], ambiguous: ambiguous.has(labelKey(labels[i])) }));
}

export const IDENTICAL_CLASSES =
  "Some classes look identical and can't be chosen. Give them distinct titles on the Classes page first.";

export const isAmbiguous = (choices: readonly ClassChoice[], id: string) =>
  choices.some(c => c.id === id && c.ambiguous);

export function choiceError(choices: readonly ClassChoice[], id: string): string | null {
  if (!choices.some(c => c.id === id)) return "Choose a class from the list.";
  return isAmbiguous(choices, id) ? IDENTICAL_CLASSES : null;
}
