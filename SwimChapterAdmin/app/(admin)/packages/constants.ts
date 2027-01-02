
export const DMY: Intl.DateTimeFormatOptions = {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
};

export const money = (n: number) => `S$${Number(n).toFixed(2)}`;

export function lessonsLeft(valueRemaining: number, ratePerLesson: number): number {
  const rate = Math.round(ratePerLesson * 100);
  if (!(rate > 0)) return 0;
  return Math.max(0, Math.floor(Math.round(valueRemaining * 100) / rate));
}
