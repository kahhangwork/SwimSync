
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../../_shared/database.overrides.ts";

export function claimInvoiceEmailRpc(supabase: SupabaseClient<Database>, invoiceId: string, manual: boolean) {
  return supabase.rpc("claim_invoice_email", {
    p_invoice_id: invoiceId,
    p_manual: manual,
  });
}
