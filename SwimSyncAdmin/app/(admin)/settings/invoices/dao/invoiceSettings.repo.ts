import { supabase } from "@/lib/supabase";
import { saveTenantSettings } from "@/lib/tenantSettings.repo";
import type { InvoiceSettings } from "../types";

export function loadInvoiceSettings(tenantId: string) {
  return supabase.from("tenants")
    .select("auto_invoice_enabled, invoice_run_day, invoice_payment_days, paynow_uen, paynow_mobile")
    .eq("id", tenantId).single<InvoiceSettings>();
}

export function saveInvoiceSettings(tenantId: string, patch: Partial<InvoiceSettings>, seen: Partial<InvoiceSettings>) {
  return saveTenantSettings<InvoiceSettings>(tenantId, patch, seen,
    "auto_invoice_enabled, invoice_run_day, invoice_payment_days, paynow_uen, paynow_mobile");
}
