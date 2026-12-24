const pad = (n: number) => String(n).padStart(2, "0");

export function fromPickerDate(date: Date): string {
  const wall = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return `${wall.getUTCFullYear()}-${pad(wall.getUTCMonth() + 1)}-${pad(wall.getUTCDate())}`;
}

export function toPickerDate(day: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return null;
  const noon = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  return fromPickerDate(noon) === day ? noon : null;
}
