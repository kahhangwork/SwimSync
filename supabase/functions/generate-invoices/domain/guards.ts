
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../../_shared/database.overrides.ts";
import {
  clampRunDay,
  dayOfMonthInTimeZone,
  previousBillingMonth,
} from "../dates.ts";
import { ChargesUnreadable, earliestBlockingEarlierMonth } from "../orderingGuard.ts";
import * as repo from "../dao/billing.repo.ts";
import type { EarlyReturn, GenerateOptions } from "../types.ts";

export type GuardContext = {
  billingMonth: string;
  monthStart: string;
  monthEnd: string;
};

export type GuardOutcome = { stop: EarlyReturn } | { go: GuardContext };

export async function runGuards(
  supabase: SupabaseClient<Database>,
  tenantId: string,
  opts: GenerateOptions,
  mode: "auto" | "manual",
  force: boolean,
  now: Date
): Promise<GuardOutcome> {
  let billingMonth: string;
  if (opts.billing_month && /^\d{4}-\d{2}$/.test(opts.billing_month)) {
    billingMonth = opts.billing_month;
  } else {
    billingMonth = previousBillingMonth(now);
  }
  const latestBillableMonth = previousBillingMonth(now);
  if (billingMonth > latestBillableMonth) {
    return { stop: {
      tenant_id: tenantId,
      billing_month: billingMonth,
      status: "month_not_ended",
      message:
        `Cannot generate invoices for ${billingMonth}: that month has not ended yet. ` +
        `Invoices cover a whole calendar month, so the latest month that can be ` +
        `billed today is ${latestBillableMonth}.`,
    } };
  }

  const [by, bm] = billingMonth.split("-").map(Number);
  const monthStart = `${billingMonth}-01`;
  const lastDay = new Date(by, bm, 0).getDate();
  const monthEnd = `${billingMonth}-${String(lastDay).padStart(2, "0")}`;

  const unreadable = (message: string): GuardOutcome => ({
    stop: {
      tenant_id: tenantId,
      billing_month: billingMonth,
      status: "tenant_unreadable",
      message,
    },
  });
  const settingsFailure = "Could not read this business's billing settings, so no invoices were made. Try again.";
  let tenantRow;
  try {
    const { data, error } = await repo.readTenantSettings(supabase, tenantId);
    if (error || !data) return unreadable(settingsFailure);
    tenantRow = data;
  } catch {
    return unreadable(settingsFailure);
  }

  if (tenantRow.suspended_at) {
    return { stop: {
      tenant_id: tenantId,
      billing_month: billingMonth,
      status: "tenant_suspended",
      message:
        "This business is suspended. No invoices are generated while it is suspended.",
    } };
  }

  if (mode === "auto") {
    const enabled = tenantRow.auto_invoice_enabled !== false;
    if (!enabled) {
      return { stop: {
        tenant_id: tenantId,
        billing_month: billingMonth,
        status: "auto_disabled",
        message:
          "Automatic invoice generation is turned off. Use manual generation from the admin panel.",
      } };
    }
  }

  if (!force) {
    const periodFailure = `Could not check whether ${billingMonth} was already closed, so no invoices were made. Try again.`;
    try {
      const { data, error } = await repo.readBillingPeriod(supabase, billingMonth, tenantId);
      if (error) return unreadable(periodFailure);
      if (data) {
        return { stop: {
          tenant_id: tenantId,
          billing_month: billingMonth,
          status: "already_complete",
          message:
            "Invoices for this billing month were previously finalised. Skipping.",
        } };
      }
    } catch {
      return unreadable(periodFailure);
    }
  }

  let blockingEarlier: string | null;
  try {
    blockingEarlier = await earliestBlockingEarlierMonth(supabase, tenantId, billingMonth, now);
  } catch (err) {
    console.error("[billing] earlier month check failed", tenantId, err);
    if (!(err instanceof ChargesUnreadable)) {
      return unreadable(`Could not check the months before ${billingMonth}, so no invoices were made. Try again.`);
    }
    return { stop: {
      tenant_id: tenantId,
      billing_month: billingMonth,
      status: "missed_lessons_unreadable",
      message: err.message,
    } };
  }
  if (blockingEarlier) {
    return { stop: {
      tenant_id: tenantId,
      billing_month: billingMonth,
      status: "earlier_month_unbilled",
      earlier_unbilled_month: blockingEarlier,
      message:
        `Cannot generate invoices for ${billingMonth}: an earlier month ` +
        `(${blockingEarlier}) still has lessons that are not billed yet. ` +
        `Bill ${blockingEarlier} first — billing a later month would seal it and ` +
        `permanently strand ${blockingEarlier}'s unmarked lessons.`,
    } };
  }

  if (mode === "auto" && !force) {
    const runDay = clampRunDay(tenantRow.invoice_run_day);
    const today = dayOfMonthInTimeZone(now);

    if (today < runDay) {
      return { stop: {
        tenant_id: tenantId,
        billing_month: billingMonth,
        status: "before_run_day",
        message:
          `Automatic invoices for ${billingMonth} are generated from day ${runDay} of the month. Today is day ${today}. Use manual generation to run now.`,
      } };
    }
  }

  return { go: { billingMonth, monthStart, monthEnd } };
}
