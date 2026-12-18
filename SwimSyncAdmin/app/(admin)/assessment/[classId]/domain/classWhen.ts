import { capitalizeDay, formatTime } from "@/lib/utils";

export function classWhen(c: { day_of_week: string; start_time: string | null; location: string | null }): string {
  const time = c.start_time ? ` ${formatTime(c.start_time)}` : "";
  return `${capitalizeDay(c.day_of_week)}${time}${c.location ? ` · ${c.location}` : ""}`;
}
