import { useState } from "react";
import { blankToNull, normalizeSgPhone } from "@/lib/sgPhone";
import * as repo from "../dao/invoices.repo";
import { payNowProxyWarning } from "./paynow";
import { paymentDaysOf, paymentDaysSaveOutcome } from "./paymentDays";

export function useTenantBilling() {
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [paymentDays, setPaymentDays] = useState<number | null>(null);
  const [savingPaymentDays, setSavingPaymentDays] = useState(false);
  const [paymentDaysMessage, setPaymentDaysMessage] = useState<string | null>(null);
  const [paynowUen, setPaynowUen] = useState<string | null>(null);
  const [paynowMobile, setPaynowMobile] = useState<string | null>(null);
  const [paynowSaved, setPaynowSaved] = useState<string | null>(null);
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
    setPaynowUen((tenant?.paynow_uen as string | null) ?? "");
    setPaynowMobile((tenant?.paynow_mobile as string | null) ?? "");
    return tid;
  }

  async function handleSavePaynow(field: "paynow_uen" | "paynow_mobile", raw: string) {
    if (!tenantId) return;
    const value =
      field === "paynow_mobile" ? blankToNull(normalizeSgPhone(raw)) : blankToNull(raw);
    const { error } = await repo.updateTenant(tenantId, {
      [field]: value,
      updated_at: new Date().toISOString(),
    });
    const warning = error ? null : payNowProxyWarning(field, value);
    setPaynowSaved(
      error
        ? `Error: ${error.message}`
        : warning
          ? `Saved — ⚠ ${warning}`
          : "PayNow details saved."
    );
    if (!error && field === "paynow_mobile") setPaynowMobile(value ?? "");
    if (!error && field === "paynow_uen") setPaynowUen(value ?? "");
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
    paynowUen,
    setPaynowUen,
    paynowMobile,
    setPaynowMobile,
    paynowSaved,
    businessName,
    loadTenant,
    handleSavePaynow,
  };
}
