
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../../_shared/database.overrides.ts";
import * as repo from "../dao/billing.repo.ts";
import type { CreatedInvoice, GenerateResult, UnclaimedStudent } from "../types.ts";
import { timingsSince } from "./timings.ts";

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
    invoiceWriteFailed: boolean;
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
    invoiceWriteFailed,
    created,
    log,
    tStart,
    tGuards,
    tTally,
  } = c;

  const monthFinished =
    classesComplete > 0 &&
    classesIncomplete === 0 &&
    deferredParents.size === 0 &&
    unclaimedBillable === 0 &&
    !invoiceWriteFailed;

  if (monthFinished) {
    await repo.sealBillingMonth(supabase, tenantId, billingMonth, invoicesCreated);
  }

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
    results: log,
    created,
    timings_ms: timingsSince(tStart, tGuards, tTally, performance.now()),
  };
}
