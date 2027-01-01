import { useState } from "react";
import * as repo from "../dao/invoices.repo";
import { paymentDaysOf, paymentDaysSaveOutcome } from "./paymentDays";

export function useTenantBilling() {
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [paymentDays, setPaymentDays] = useState<number | null>(null);
  const [savingPaymentDays, setSavingPaymentDays] = useState(false);
  const [paymentDaysMessage, setPaymentDaysMessage] = useState<string | null>(null);
  const [businessName, setBusinessName] = useState("your swim school");

  async function loadTenant(): Promise<string | null> {
    const { data: auth } = await repo.getUser();
    if (!auth.user) return null;

    const { data: profile } = await repo.fetchProfile(auth.user.id);

    setIsPlatformAdmin(profile?.role === "platform_admin");
    const tid = (profile?.tenant_id as string | null) ?? null;
    setTenantId(tid);
    if (!tid) return null;

    const { data: tenant } = await repo.fetchTenant(tid);

    setBusinessName((tenant?.display_name as string | null) ?? "your swim school");
    setPaymentDays(paymentDaysOf(tenant?.invoice_payment_days));
    return tid;
  }

  async function handleSavePaymentDays(next: number) {
    if (!tenantId) return;
    const clamped = Math.min(90, Math.max(1, Math.trunc(next) || 1));
    setSavingPaymentDays(true);
    setPaymentDaysMessage(null);
    const { error } = await repo.updateTenant(tenantId, {
      invoice_payment_days: clamped,
      updated_at: new Date().toISOString(),
    });
    const { data: stored, error: readError } = await repo.fetchTenant(tenantId);
    const outcome = paymentDaysSaveOutcome(
      clamped,
      error?.message ?? null,
      readError || !stored ? undefined : stored.invoice_payment_days
    );
    if (outcome.days !== null) setPaymentDays(outcome.days);
    setPaymentDaysMessage(outcome.message);
    setSavingPaymentDays(false);
  }

  return {
    tenantId,
    isPlatformAdmin,
    paymentDays,
    setPaymentDays,
    savingPaymentDays,
    paymentDaysMessage,
    handleSavePaymentDays,
    businessName,
    loadTenant,
  };
}
