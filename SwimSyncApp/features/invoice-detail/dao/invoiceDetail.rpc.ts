import { supabase } from "@/lib/supabase";

export const claimInvoicePaid = (invoiceId: string) =>
  supabase.rpc("claim_invoice_paid", {
    p_invoice_id: invoiceId,
  });
