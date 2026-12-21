export function clampExtDays(next: number): number {
  return Math.min(90, Math.max(0, Math.trunc(next)));
}
