import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../../_shared/database.overrides.ts";
import * as repo from "../dao/billing.repo.ts";
import * as rpc from "../dao/billing.rpc.ts";
import type { CreatedInvoice, InvoiceItem } from "../types.ts";

const PRICE_CHANGED = "PR001";
const MARK_CHANGED = "MK001";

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
): Promise<{ invoicesCreated: number; invoiceWritesFailed: number; pricesChanged: number; marksChanged: number }> {
  const { tenantId, billingMonth, deferredParents, created, log } = c;
  let invoicesCreated = 0;
  let invoiceWritesFailed = 0;
  let pricesChanged = 0;
  let marksChanged = 0;

  const billingAny = [...parentItems.values()].some((items) => items.length > 0);
  const existingInvoices = billingAny
    ? await repo.readExistingInvoices(supabase, tenantId, billingMonth)
    : [];
  const alreadyInvoiced = new Set(existingInvoices.map((i) => i.parent_id));
  for (const parentId of [...parentItems.keys()].sort()) {
    const items = parentItems.get(parentId)!;
    if (!items.length) continue;

    if (deferredParents.has(parentId)) {
      log.push({
        parent_id: parentId,
        billing_month: billingMonth,
        skipped: "deferred_incomplete_class",
        pending_items: items.length,
      });
      continue;
    }

    items.sort(
      (a, b) =>
        a.session_date.localeCompare(b.session_date) ||
        a.class_title.localeCompare(b.class_title) ||
        a.student_id.localeCompare(b.student_id)
    );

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
      invoiceWritesFailed++;
      if (writeErr?.code === PRICE_CHANGED) pricesChanged++;
      if (writeErr?.code === MARK_CHANGED) marksChanged++;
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
      referral: Number(invoice.referral_discount),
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
        missed: i.attendance_status === "absent",
      })),
    });
    log.push({
      parent_id: parentId,
      invoice_id: invoice.invoice_id,
      billing_month: billingMonth,
      gross,
      package: 0,
      referral: Number(invoice.referral_discount),
      credit: Number(invoice.credit_applied),
      net: Number(invoice.net_amount),
    });
  }

  return { invoicesCreated, invoiceWritesFailed, pricesChanged, marksChanged };
}
