
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../../_shared/database.overrides.ts";
import * as repo from "../dao/billing.repo.ts";
import type { CreatedInvoice, GenerateResult, UnclaimedStudent } from "../types.ts";
import { timingsSince } from "./timings.ts";

function writeFailedMessage(families: number, pricesChanged: number, marksChanged: number): string {
  if (pricesChanged === families || marksChanged === families) {
    return `${pricesChanged === families ? "A class price" : "An attendance mark"} changed while the invoices were being made, so ` +
      `${families === 1 ? "1 family was" : `${families} families were`} not billed. Press Generate again.`;
  }
  return families === 1
    ? "1 family was not billed: the invoice could not be saved. Press Generate again."
    : `${families} families were not billed: their invoices could not be saved. Press Generate again.`;
}

export async function sealAndReport(
  supabase: SupabaseClient<Database>,
  c: {
    tenantId: string;
    billingMonth: string;
    mode: "auto" | "manual";
    force: boolean;
    classesComplete: number;
    classesIncomplete: number;
    deferredParents: ReadonlySet<string>;
    unclaimedBillable: number;
    unclaimedStudents: UnclaimedStudent[];
    invoicesCreated: number;
    invoiceWritesFailed: number;
    pricesChanged: number;
    marksChanged: number;
    created: CreatedInvoice[];
    log: unknown[];
    tStart: number;
    tGuards: number;
    tTally: number;
  }
): Promise<GenerateResult> {
  const {
    tenantId,
    billingMonth,
    mode,
    force,
    classesComplete,
    classesIncomplete,
    deferredParents,
    unclaimedBillable,
    unclaimedStudents,
    invoicesCreated,
    invoiceWritesFailed,
    pricesChanged,
    marksChanged,
    created,
    log,
    tStart,
    tGuards,
    tTally,
  } = c;

  const ready =
    classesComplete > 0 &&
    classesIncomplete === 0 &&
    deferredParents.size === 0 &&
    unclaimedBillable === 0 &&
    invoiceWritesFailed === 0;

  const monthFinished = ready && await repo.sealBillingMonth(supabase, tenantId, billingMonth, invoicesCreated)
    .catch(() => false);

  return {
    tenant_id: tenantId,
    billing_month: billingMonth,
    mode,
    forced: force,
    invoices_created: invoicesCreated,
    classes_still_incomplete: classesIncomplete,
    parents_deferred: deferredParents.size,
    unclaimed_billable: unclaimedBillable,
    ...(unclaimedStudents.length ? { unclaimed_students: unclaimedStudents } : {}),
    sealed: monthFinished,
    status: monthFinished
      ? "complete — billing month sealed"
      : ready || invoiceWritesFailed > 0
      ? "invoice_write_failed"
      :
      classesIncomplete === 0 && deferredParents.size === 0 && unclaimedBillable > 0
      ? `open — ${unclaimedBillable} billable lesson(s) have no parent account to bill`
      :
      classesComplete === 0 && classesIncomplete === 0
      ? "nothing_to_bill"
      : mode === "manual"
      ? "manual run complete — month left open, attendance still incomplete"
      : deferredParents.size > 0
      ? `partial — ${deferredParents.size} parent(s) deferred, will retry tomorrow`
      : "partial — will retry tomorrow",
    ...(classesComplete === 0 && classesIncomplete === 0
      ? {
          message:
            `No lessons are recorded for ${billingMonth}, so there is nothing to invoice. ` +
            `The month has been left OPEN — generate again once attendance is marked.`,
        }
      : {}),
    ...(invoiceWritesFailed > 0 ? { message: writeFailedMessage(invoiceWritesFailed, pricesChanged, marksChanged) } : {}),
    ...(ready && !monthFinished ? {
      message: "Could not confirm month closure. Existing invoices are saved. Press Generate again.",
    } : {}),
    results: log,
    created,
    timings_ms: timingsSince(tStart, tGuards, tTally, performance.now()),
  };
}
