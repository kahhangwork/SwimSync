import { monthGridDates } from "@/lib/calendarLessons";

export function monthDates(anchor: string): string[] {
  const all = monthGridDates(anchor);
  const weekOf = (i: number) => all.slice(i - (i % 7), i - (i % 7) + 7);
  return all.filter((_, i) => weekOf(i).some((d) => d.slice(0, 7) === anchor.slice(0, 7)));
}
