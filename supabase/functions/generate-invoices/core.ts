
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../_shared/database.overrides.ts";
import {
  APP_TIMEZONE,
  dateInTimeZone,
  previousBillingMonth,
} from "./dates.ts";
import { runGuards } from "./domain/guards.ts";
import { readPhase1, type Phase1 } from "./domain/phase1.ts";
import { ChargesUnreadable } from "./orderingGuard.ts";
import { tallyClasses } from "./domain/tally.ts";
import { reduceUnclaimed } from "./domain/unclaimed.ts";
import { incompleteAttendanceStop } from "./domain/hardStop.ts";
import { dropDrawnLessons } from "./domain/drawn.ts";
import { dropSettledLessons } from "./domain/settled.ts";
import { unpricedClasses, unpricedStop } from "./domain/unpriced.ts";
import { writeInvoices } from "./domain/invoices.ts";
import { sealAndReport } from "./domain/seal.ts";
import * as repo from "./dao/billing.repo.ts";
import { BillingReadError } from "./dao/paging.ts";
import type {
  CreatedInvoice,
  GenerateOptions,
  GenerateResult,
} from "./types.ts";

export async function generateInvoices(
  supabase: SupabaseClient<Database>,
  opts: GenerateOptions = {}
): Promise<GenerateResult> {
  const billingMonthForResult =
    opts.billing_month && /^\d{4}-\d{2}$/.test(opts.billing_month)
      ? opts.billing_month
      : previousBillingMonth(opts.now instanceof Date ? opts.now : new Date());

  const run = async (tenantId: string): Promise<GenerateResult> => {
    try {
      return await generateForTenant(supabase, tenantId, opts);
    } catch (error) {
      if (!(error instanceof BillingReadError)) throw error;
      console.error("[billing] school read failed", tenantId, error);
      return {
        tenant_id: tenantId, billing_month: billingMonthForResult, status: "tenant_unreadable",
        invoices_created: 0, sealed: false,
        message: "Could not confirm all lesson and payment records. No invoices were made for this school. Try again.",
      };
    }
  };
  if (opts.tenant_id) return await run(opts.tenant_id);

  const perTenant: GenerateResult[] = [];
  for (const t of await repo.listTenantIds(supabase)) {
    perTenant.push(await run(t.id));
  }

  const created = perTenant.flatMap((r) => r.created ?? []);
  const blocking = perTenant.flatMap((r) => r.blocking ?? []);
  const invoicesCreated = perTenant.reduce((n, r) => n + (r.invoices_created ?? 0), 0);

  return {
    billing_month: billingMonthForResult,
    mode: opts.mode === "manual" ? "manual" : "auto",
    forced: opts.force === true,
    status: `processed ${perTenant.length} tenant(s)`,
    invoices_created: invoicesCreated,
    blocking,
    created,
    per_tenant: perTenant,
  };
}

async function generateForTenant(
  supabase: SupabaseClient<Database>,
  tenantId: string,
  opts: GenerateOptions = {}
): Promise<GenerateResult> {
  const tStart = performance.now();
  const mode = opts.mode === "manual" ? "manual" : "auto";
  const force = opts.force === true;
  const now = opts.now instanceof Date ? opts.now : new Date();

  const guarded = await runGuards(supabase, tenantId, opts, mode, force, now);
  if ("stop" in guarded) return guarded.stop;
  const { billingMonth, monthStart, monthEnd } = guarded.go;

  const tGuards = performance.now();
  let phase1: Phase1;
  try {
    phase1 = await readPhase1(supabase, tenantId, monthStart, monthEnd);
  } catch (err) {
    if (!(err instanceof ChargesUnreadable)) throw err;
    return { tenant_id: tenantId, billing_month: billingMonth, status: "missed_lessons_unreadable", message: err.message };
  }

  const log: unknown[] = [];
  const created: CreatedInvoice[] = [];
  const todayDate = dateInTimeZone(now, APP_TIMEZONE);

  const {
    parentItems,
    deferredParents,
    blocking,
    classesIncomplete,
    classesComplete,
    unclaimedAttendance,
    unpricedLessons,
  } = tallyClasses({ ...phase1, tenantId, monthStart, monthEnd, todayDate, log });

  const { unclaimedStudents, unclaimedBillable } = await reduceUnclaimed(
    supabase,
    tenantId,
    unclaimedAttendance
  );

  if (blocking.length) {
    return incompleteAttendanceStop({
      tenantId, billingMonth, mode, force, blocking, classesIncomplete, deferredParents,
      unclaimedBillable, log, tStart, tGuards,
    });
  }

  await dropSettledLessons(supabase, parentItems, { tenantId, log });

  const drawn = await dropDrawnLessons(supabase, parentItems, {
    tenantId, billingMonth, mode, force, log,
  });
  if ("stop" in drawn) return drawn.stop;

  if (unpricedLessons.length) {
    const invoiced = await repo.readExistingInvoices(supabase, tenantId, billingMonth);
    const unpriced = unpricedClasses(unpricedLessons, parentItems, new Set(invoiced.map((i) => i.parent_id)));
    if (unpriced.length) {
      return unpricedStop({
        tenantId, billingMonth, mode, force, unpriced, unclaimedBillable, unclaimedStudents, log,
      });
    }
  }

  const tTally = performance.now();

  const { invoicesCreated, invoiceWritesFailed, pricesChanged, marksChanged } = await writeInvoices(supabase, parentItems, {
    tenantId, billingMonth, deferredParents, created, log,
  });

  return await sealAndReport(supabase, {
    tenantId, billingMonth, mode, force, classesComplete, classesIncomplete, deferredParents,
    unclaimedBillable, unclaimedStudents, invoicesCreated, invoiceWritesFailed, pricesChanged, marksChanged,
    created, log, tStart, tGuards, tTally,
  });
}
