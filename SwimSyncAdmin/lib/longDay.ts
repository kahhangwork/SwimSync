import { formatSgDate } from "./lessonDates";

export function longDay(ymd: string): string {
  return `${formatSgDate(ymd, { weekday: "short" })} ${formatSgDate(ymd, { day: "numeric", month: "short", year: "numeric" })}`;
}

export function dayMatches(ymd: string, term: string): boolean {
  const plain = term.replace(/,/g, "");
  const shown = longDay(ymd).toLowerCase();
  return (/\s\d{4}$/.test(plain) ? shown : shown.slice(0, -5)).includes(plain);
}

const MONTHS = Array.from({ length: 12 }, (_, i) => {
  const number = String(i + 1).padStart(2, "0");
  return { number, name: formatSgDate(`2026-${number}-01`, { month: "long" }).toLowerCase() };
});

function monthNumber(word: string): string | undefined {
  return word.length < 3 ? undefined : MONTHS.find((m) => m.name.startsWith(word))?.number;
}

export function storedDayTerm(term: string): string {
  const plain = term.toLowerCase().replace(/,/g, " ").trim().replace(/\s+/g, " ");
  const day = /^(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]* )?(\d{1,2}) ([a-z]+)(?: (\d{1,4}))?$/.exec(plain);
  const month = monthNumber(day?.[2] ?? "");
  if (day && month) return `${day[3]?.length === 4 ? day[3] : ""}-${month}-${day[1].padStart(2, "0")}`;
  const whole = /^([a-z]+) (\d{4})$/.exec(plain);
  const wholeMonth = monthNumber(whole?.[1] ?? "");
  return whole && wholeMonth ? `${whole[2]}-${wholeMonth}-` : term;
}
