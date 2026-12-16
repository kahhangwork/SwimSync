// The billing engine's Postgres-function calls, moved verbatim out of core.ts
// (EDGE_FUNCTIONS_REFACTOR_PLAN.md B2).
//
// ORCHESTRATE, NEVER REPLACE: apply_credit_to_invoice locks the balance row and the
// notes FOR UPDATE and draws FIFO in ONE transaction (20260818000200). Calling it is
// the only correct way to draw credit; never re-implement any part of it here or in
// the engine.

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
