import { formatSgDate } from "./lessonDates";

export function longDay(ymd: string): string {
  return `${formatSgDate(ymd, { weekday: "short" })} ${formatSgDate(ymd, { day: "numeric", month: "short", year: "numeric" })}`;
}

export function dayMatches(ymd: string, term: string): boolean {
  const plain = term.replace(/,/g, "");
  const shown = longDay(ymd).toLowerCase();
  return (/\s\d{4}$/.test(plain) ? shown : shown.slice(0, -5)).includes(plain);
}
