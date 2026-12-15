import { useState } from "react";
import { blankToNull, normalizeSgPhone } from "@/lib/sgPhone";
import * as repo from "../dao/invoices.repo";
import { payNowProxyWarning } from "./paynow";
import { runDaySaveOutcome } from "./runDay";
import { paymentDaysOf, paymentDaysSaveOutcome } from "./paymentDays";

export function useTenantBilling() {
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [autoEnabled, setAutoEnabled] = useState<boolean | null>(null);
  const [togglingAuto, setTogglingAuto] = useState(false);
  const [runDay, setRunDay] = useState<number | null>(null);
  const [savingRunDay, setSavingRunDay] = useState(false);
  const [runDayMessage, setRunDayMessage] = useState<string | null>(null);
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
    setAutoEnabled(tenant?.auto_invoice_enabled ?? true);
    const n = Number(tenant?.invoice_run_day);
    setRunDay(Number.isFinite(n) && n >= 1 ? Math.min(28, n) : 7);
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

  async function handleSaveRunDay(next: number) {
    if (!tenantId) return;
    const clamped = Math.min(28, Math.max(1, Math.trunc(next)));
    setSavingRunDay(true);
    setRunDayMessage(null);
    const { error } = await repo.updateTenant(tenantId, {
      invoice_run_day: clamped,
      updated_at: new Date().toISOString(),
    });
    const { data: stored, error: readError } = await repo.fetchTenant(tenantId);
    const outcome = runDaySaveOutcome(
      clamped,
      error?.message ?? null,
      readError || !stored ? undefined : stored.invoice_run_day
    );
    if (outcome.day !== null) setRunDay(outcome.day);
    setRunDayMessage(outcome.message);
    setSavingRunDay(false);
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

  async function handleToggleAuto() {
    if (autoEnabled === null || !tenantId) return;
    setTogglingAuto(true);
    const next = !autoEnabled;
    const { error } = await repo.updateTenant(tenantId, {
      auto_invoice_enabled: next,
      updated_at: new Date().toISOString(),
    });
    if (!error) setAutoEnabled(next);
    setTogglingAuto(false);
  }

  return {
    tenantId,
    isPlatformAdmin,
    autoEnabled,
    togglingAuto,
    runDay,
    setRunDay,
    savingRunDay,
    runDayMessage,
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
    handleSaveRunDay,
    handleToggleAuto,
  };
}
