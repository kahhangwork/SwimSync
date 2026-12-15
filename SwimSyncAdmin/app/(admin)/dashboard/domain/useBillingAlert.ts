import { useEffect, useState } from "react";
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
import {
  getAuthUser,
  loadBillingMonthsInput,
  loadProfileTenantId,
} from "../dao/dashboard.repo";
import { packageMonthFunding } from "../dao/dashboard.rpc";

export function useBillingAlert() {
  const [summary, setSummary] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data: auth } = await getAuthUser();
      if (!auth.user) return;
      const { data: profile } = await loadProfileTenantId(auth.user.id);
      const tenantId = profile?.tenant_id as string | undefined;
      if (!tenantId) return;

      const latestBillableMonth = previousBillingMonth();
      const [[tenant, periods, runs, invoices], funding] = await Promise.all([
        loadBillingMonthsInput(
          tenantId,
          monthsBefore(latestBillableMonth, INVOICE_MONTH_WINDOW)
        ),
        packageMonthFunding(tenantId),
      ]);
      if (tenant.error || periods.error || runs.error || invoices.error) return;

      const rows = deriveBillingMonths({
        periods: (periods.data ?? []) as BillingPeriod[],
        runs: (runs.data ?? []).map(mapBillingRun),
        invoiceMonths: [
          ...new Set((invoices.data ?? []).map((i) => i.billing_month as string)),
        ],
        latestBillableMonth,
        todaySg: todayInSg(),
        runDay: runDayOf(tenant.data?.invoice_run_day),
        funding: funding.error ? [] : ((funding.data ?? []) as MonthFunding[]),
      });
      setSummary(attentionSummary(rows));
    })();
  }, []);

  return { summary };
}
