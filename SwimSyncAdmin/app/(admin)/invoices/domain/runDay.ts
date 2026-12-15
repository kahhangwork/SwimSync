import { runDayOf } from "@/lib/billingMonths";

export function runDaySaveOutcome(
  wanted: number,
  updateError: string | null,
  storedRaw: unknown
): { day: number | null; message: string | null } {
  if (storedRaw === undefined) {
    return {
      day: null,
      message: updateError
        ? `Error: ${updateError} — reload to see the saved run day.`
        : "Could not confirm the run day saved — reload to check.",
    };
  }
  const stored = runDayOf(storedRaw);
  if (updateError) return { day: stored, message: `Error: ${updateError}` };
  if (stored !== wanted) {
    return { day: stored, message: `Not saved — the run day is still ${stored}.` };
  }
  return { day: stored, message: null };
}
