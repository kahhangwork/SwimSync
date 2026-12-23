import { formatSgDate, monthBounds, previousBillingMonth } from "@/lib/lessonDates";

export const monthName = (month: string) => formatSgDate(`${month}-01`, { month: "long", year: "numeric" });

export function recentMonths(today: string, count = 12): string[] {
  const months = [today.slice(0, 7)];
  while (months.length < count) months.push(previousBillingMonth(`${months[months.length - 1]}-01`));
  return months;
}

export function monthOf(from: string, to: string): string | null {
  if (!from && !to) return "";
  const { start, end } = monthBounds(from.slice(0, 7));
  return from && start === from && end === to ? from.slice(0, 7) : null;
}
