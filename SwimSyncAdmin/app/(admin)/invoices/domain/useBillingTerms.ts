import { useEffect, useState } from "react";
import { runDayOf } from "@/lib/billingMonths";
import * as repo from "../dao/invoices.repo";
import { paymentDaysOf } from "./paymentDays";

export type BillingTerms = { runDay: number; paymentDays: number };

async function read(tenantId: string): Promise<BillingTerms | null> {
  try {
    const { data, error } = await repo.fetchTenant(tenantId);
    if (error || !data) return null;
    return { runDay: runDayOf(data.invoice_run_day), paymentDays: paymentDaysOf(data.invoice_payment_days) };
  } catch {
    return null;
  }
}

export function useBillingTerms(tenantId: string | null): BillingTerms | null {
  const [loaded, setLoaded] = useState<{ tenantId: string; terms: BillingTerms | null }>();
  useEffect(() => {
    if (!tenantId) return;
    let live = true;
    void read(tenantId).then((terms) => { if (live) setLoaded({ tenantId, terms }); });
    return () => { live = false; };
  }, [tenantId]);
  return loaded && loaded.tenantId === tenantId ? loaded.terms : null;
}
