
import type { RunTimings } from "../types.ts";

export function timingsSince(
  tStart: number,
  tGuards: number,
  tTally: number,
  tInvoices: number | null
): RunTimings {
  const end = tInvoices ?? tTally;
  return {
    guards: Math.round(tGuards - tStart),
    tally: Math.round(tTally - tGuards),
    invoices: tInvoices === null ? 0 : Math.round(tInvoices - tTally),
    total: Math.round(end - tStart),
  };
}
