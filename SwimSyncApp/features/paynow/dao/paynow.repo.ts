import { supabase } from "@/lib/supabase";

export const fetchPackageForPay = (packageId: string) =>
  supabase
    .from("parent_packages")
    .select("name, amount_payable, reference_number, tenants(display_name, paynow_qr_url, paynow_uen, paynow_mobile)")
    .eq("id", packageId)
    .single();

export const fetchInvoiceForPay = (invoiceId: string) =>
  supabase
    .from("invoices")
    .select("net_amount, billing_month, reference_number, tenants(display_name, paynow_qr_url, paynow_uen, paynow_mobile)")
    .eq("id", invoiceId)
    .single();
