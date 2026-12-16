
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../../_shared/database.overrides.ts";
import type { InvoiceItem } from "../types.ts";

export function createInvoiceWithItems(
  supabase: SupabaseClient<Database>,
  parentId: string,
  tenantId: string,
  billingMonth: string,
  items: readonly InvoiceItem[],
) {
  return supabase.rpc("create_invoice_with_items", {
    p_parent_id: parentId,
    p_tenant_id: tenantId,
    p_billing_month: billingMonth,
    p_items: items.map((i) => ({ ...i })),
  });
}
