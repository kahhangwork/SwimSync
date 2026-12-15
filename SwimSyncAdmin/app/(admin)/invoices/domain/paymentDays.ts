export function paymentDaysOf(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 ? Math.min(90, Math.trunc(n)) : 14;
}

export function paymentDaysSaveOutcome(
  wanted: number,
  updateError: string | null,
  storedRaw: unknown
): { days: number | null; message: string | null } {
  if (storedRaw === undefined) {
    return {
      days: null,
      message: updateError
        ? `Error: ${updateError} — reload to see the saved days to pay.`
        : "Could not confirm the days to pay saved — reload to check.",
    };
  }
  const stored = paymentDaysOf(storedRaw);
  if (updateError) return { days: stored, message: `Error: ${updateError}` };
  if (stored !== wanted) {
    return { days: stored, message: `Not saved — families still have ${stored} days to pay.` };
  }
  return { days: stored, message: null };
}
