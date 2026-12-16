import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../../_shared/database.overrides.ts";
import * as repo from "../dao/billing.repo.ts";
import * as rpc from "../dao/billing.rpc.ts";
import type { CreatedInvoice, InvoiceItem } from "../types.ts";

export async function writeInvoices(
  supabase: SupabaseClient<Database>,
  parentItems: Map<string, InvoiceItem[]>,
  c: {
    tenantId: string;
    billingMonth: string;
    deferredParents: ReadonlySet<string>;
    created: CreatedInvoice[];
    log: unknown[];
  }
): Promise<{ invoicesCreated: number; invoiceWriteFailed: boolean }> {
  const { tenantId, billingMonth, deferredParents, created, log } = c;
  let invoicesCreated = 0;
  // A month with a failed write must never be sealed — sealing would lock out
  // the very retry that would have fixed it.
  let invoiceWriteFailed = false;

  const billingAny = [...parentItems.values()].some((items) => items.length > 0);
  const existingInvoices = billingAny
    ? await repo.readExistingInvoices(supabase, tenantId, billingMonth)
    : [];
  const alreadyInvoiced = new Set(existingInvoices.map((i) => i.parent_id));
  // Note: deferredParents can no longer be populated on a run that reaches
  // here (the hard stop above returns first). The check below is kept as an
  // inner guard — it is correct, it costs nothing, and it is the right
  // behaviour if the block is ever relaxed to per-parent.
  // Sorted for deterministic ordering across runs.
  for (const parentId of [...parentItems.keys()].sort()) {
    const items = parentItems.get(parentId)!;
    if (!items.length) continue;

    // A child of theirs sits in a class with unmarked attendance — bill
    // nothing this run rather than lock in a partial invoice.
    if (deferredParents.has(parentId)) {
      log.push({
        parent_id: parentId,
        billing_month: billingMonth,
        skipped: "deferred_incomplete_class",
        pending_items: items.length,
      });
      continue;
    }

    // Chronological, so the invoice and its email read in lesson order even
    // when items come from several classes.
    items.sort(
      (a, b) =>
        a.session_date.localeCompare(b.session_date) ||
        a.class_title.localeCompare(b.class_title) ||
        a.student_id.localeCompare(b.student_id)
    );

    // Skip if this parent already has an invoice for the billing month.
    // Cannot fire within a run any more (each parent is visited exactly
    // once) — this guards RE-RUNS: the daily cron on an unsealed month, or
    // a manual run after an auto one. Removing it reopens double-billing.
    // (batched above — one read for the tenant-month)
    if (alreadyInvoiced.has(parentId)) {
      log.push({
        parent_id: parentId,
        billing_month: billingMonth,
        skipped: "already_exists",
      });
      continue;
    }

    const gross = items.reduce((s, i) => s + i.amount, 0);
    const { data: written, error: writeErr } = await rpc.createInvoiceWithItems(
      supabase, parentId, tenantId, billingMonth, items
    );
    const invoice = written?.[0];

    if (writeErr || !invoice) {
      invoiceWriteFailed = true;
      log.push({
        parent_id: parentId,
        error: `create_invoice_with_items failed: ${writeErr?.message ?? "no row returned"}`,
      });
      continue;
    }

    invoicesCreated++;
    created.push({
      invoice_id: invoice.invoice_id,
      parent_id: parentId,
      tenant_id: tenantId,
      billing_month: billingMonth,
      gross,
      package: 0,
      credit: Number(invoice.credit_applied),
      balance_adjustment: Number(invoice.balance_adjustment),
      net: Number(invoice.net_amount),
      due_date: invoice.due_date,
      items: items.map((i) => ({
        student_id: i.student_id,
        student_name: i.student_name,
        session_date: i.session_date,
        class_title: i.class_title,
        amount: i.amount,
      })),
    });
    log.push({
      parent_id: parentId,
      invoice_id: invoice.invoice_id,
      billing_month: billingMonth,
      gross,
      package: 0,
      credit: Number(invoice.credit_applied),
      net: Number(invoice.net_amount),
    });
  }

  return { invoicesCreated, invoiceWriteFailed };
}
