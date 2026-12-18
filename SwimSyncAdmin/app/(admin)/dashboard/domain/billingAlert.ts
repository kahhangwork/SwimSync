import { previousBillingMonth, todayInSg } from "@/lib/lessonDates";
import {
  INVOICE_MONTH_WINDOW,
  attentionSummary,
  deriveBillingMonths,
  mapBillingRun,
  monthsBefore,
  runDayOf,
  type BillingPeriod,
  type MonthFunding,
} from "@/lib/billingMonths";
import { loadBillingMonthsInput } from "../dao/dashboard.repo";
import { packageMonthFunding } from "../dao/dashboard.rpc";

export async function loadBillingAlert(tenantId: string): Promise<{ summary: string | null; failed: boolean }> {
  const latestBillableMonth = previousBillingMonth();
  const [[tenant, periods, runs, invoices], funding] = await Promise.all([
    loadBillingMonthsInput(
      tenantId,
      monthsBefore(latestBillableMonth, INVOICE_MONTH_WINDOW)
    ),
    packageMonthFunding(tenantId),
  ]);
  if (tenant.error || periods.error || runs.error || invoices.error || funding.error) return { summary: null, failed: true };

  const rows = deriveBillingMonths({
    periods: (periods.data ?? []) as BillingPeriod[],
    runs: (runs.data ?? []).map(mapBillingRun),
    invoiceMonths: [
      ...new Set((invoices.data ?? []).map((i) => i.billing_month as string)),
    ],
    latestBillableMonth,
    todaySg: todayInSg(),
    runDay: runDayOf(tenant.data?.invoice_run_day),
    funding: (funding.data ?? []) as MonthFunding[],
  });
  return { summary: attentionSummary(rows), failed: false };
}
