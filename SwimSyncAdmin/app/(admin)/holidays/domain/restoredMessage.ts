import { longDay } from "@/lib/longDay";
import { todayInSg } from "@/lib/lessonDates";

export function restoredMessage(date: string, restored: number, voided: number): string {
  const day = longDay(date);
  const unsaved = Math.max(voided - restored, 0);
  const parts: string[] = [];
  if (restored > 0) parts.push(`Brought back ${restored} mark${restored === 1 ? "" : "s"} on ${day}.`);
  else parts.push(`Restored the lessons on ${day}.`);
  if (unsaved > 0 && date <= todayInSg()) {
    parts.push(unsaved === 1
      ? "1 attendance record had no saved mark, so enter that mark again."
      : `${unsaved} attendance records had no saved mark, so enter those marks again.`);
  }
  return parts.join(" ");
}
