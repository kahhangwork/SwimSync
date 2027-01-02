
export function nowMinutesInSg(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Singapore",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? "0");

  const hour = get("hour") % 24;
  return hour * 60 + get("minute");
}

export function toMinutes(time: string): number {
  const [h, m] = time.split(":");
  return Number(h) * 60 + Number(m);
}

export function isNowInRange(
  start: string,
  end: string,
  nowMinutes: number
): boolean {
  return nowMinutes >= toMinutes(start) && nowMinutes <= toMinutes(end);
}

export function hasEndedInSg(end: string, nowMinutes: number): boolean {
  return nowMinutes > toMinutes(end);
}

export function hasLessonEnded(
  date: string,
  today: string,
  end: string,
  nowMinutes: number
): boolean {
  if (date < today) return true;
  if (date > today) return false;
  return hasEndedInSg(end, nowMinutes);
}

export function greetingFor(nowMinutes: number): string {
  if (nowMinutes < 12 * 60) return "Good morning";
  if (nowMinutes < 18 * 60) return "Good afternoon";
  return "Good evening";
}
