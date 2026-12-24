import { longDay } from "@/lib/longDay";
import { todayInSg } from "@/lib/lessonDates";
import type { RestoredDay } from "../dao/holidays.repo";

function named(names: string[]): string {
  if (names.length > 3) return `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
}

export function restoredMessage(date: string, { restored, unsaved, invoiced }: RestoredDay): string {
  const day = longDay(date);
  if (restored + unsaved === 0) return `The lessons on ${day} are already restored.`;
  const parts = [restored > 0
    ? `Brought back ${restored} mark${restored === 1 ? "" : "s"} on ${day}.`
    : `Restored the lessons on ${day}.`];
  if (unsaved > 0 && date <= todayInSg()) {
    parts.push(unsaved === 1
      ? "1 attendance record had no saved mark, so enter that mark again."
      : `${unsaved} attendance records had no saved mark, so enter those marks again.`);
  }
  if (invoiced.length > 0) {
    parts.push(`No package can pay for ${named(invoiced)} any more, so this day goes on an invoice instead.`);
  }
  return parts.join(" ");
}
