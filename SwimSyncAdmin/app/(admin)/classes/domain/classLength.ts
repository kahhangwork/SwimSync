const DAY = 24 * 60;

const clock = (time: string) => {
  const [hours, minutes] = time.split(":");
  return Number(hours) * 60 + Number(minutes);
};

export const minutesBetween = (start: string, end: string) => clock(end) - clock(start);

export function endAfter(start: string, minutes: number): string | null {
  const end = clock(start) + minutes;
  if (!Number.isInteger(end) || end < 0 || end >= DAY) return null;
  return `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
}

export function lengthFrom(text: string): number | null {
  const clean = text.trim();
  const minutes = Number(clean);
  return /^\d+$/.test(clean) && minutes > 0 && minutes < DAY ? minutes : null;
}

export const LENGTH_HINT = "Enter whole minutes, such as 45.";

export const lengthProblem = (text: string): string | null =>
  text.trim() === "" || lengthFrom(text) !== null ? null : LENGTH_HINT;
