import { assertEquals } from "jsr:@std/assert@1";
import { writeInvoices } from "../domain/invoices.ts";
import type { CreatedInvoice, InvoiceItem } from "../types.ts";
import { fakeDb } from "./fakeDb.ts";

const item = (session_date: string, amount: number, student_id = "child-1"): InvoiceItem => ({
  student_id,
  lesson_session_id: `session-${session_date}`,
  attendance_status: "present",
  amount,
  class_title: "Sat Beginners",
  session_date,
  student_name: "Alice",
  price_class_id: "class-sat",
});

const SETTLED: Record<string, { credit_applied: number; balance_adjustment: number; net_amount: number }> = {
  "parent-a": { credit_applied: 10, balance_adjustment: 5, net_amount: 70.5 },
  "parent-b": { credit_applied: 7, balance_adjustment: 0, net_amount: 15 },
};

type Invoiced = { parent_id: string; tenant_id: string; billing_month: string };

async function write(parentItems: Map<string, InvoiceItem[]>, invoiced: Invoiced[] = []) {
  const { db } = fakeDb(
    {
      invoices: invoiced.map((row, i) => ({ id: `old-${i}`, ...row })),
    },
    {
      create_invoice_with_items: (args) => [{
        invoice_id: `invoice-${args.p_parent_id}`,
        ...SETTLED[String(args.p_parent_id)],
        due_date: "2027-01-15",
      }],
    },
  );
  const created: CreatedInvoice[] = [];
  const result = await writeInvoices(db, parentItems, {
    tenantId: "tenant-1", billingMonth: "2026-12", deferredParents: new Set(), created, log: [],
  });
  return { created, result };
}

Deno.test("invoice email figures: the lessons total is each family's own lessons, added up", async () => {
  const { created, result } = await write(new Map([
    ["parent-a", [item("2026-12-05", 30), item("2026-12-12", 45.5)]],
    ["parent-b", [item("2026-12-05", 22, "child-2")]],
  ]));
  assertEquals(result, { invoicesCreated: 2, invoiceWritesFailed: 0, pricesChanged: 0, marksChanged: 0 });
  assertEquals(
    created.map((c) => [c.parent_id, c.gross, c.credit, c.balance_adjustment, c.net]),
    [["parent-a", 75.5, 10, 5, 70.5], ["parent-b", 22, 7, 0, 15]],
  );
});

Deno.test("already invoiced: only the same school and month counts, so the other family is still billed", async () => {
  const { created, result } = await write(
    new Map([["parent-a", [item("2026-12-05", 30)]], ["parent-b", [item("2026-12-05", 22)]]]),
    [
      { parent_id: "parent-a", tenant_id: "tenant-1", billing_month: "2026-12" },
      { parent_id: "parent-b", tenant_id: "tenant-2", billing_month: "2026-12" },
      { parent_id: "parent-b", tenant_id: "tenant-1", billing_month: "2026-11" },
    ],
  );
  assertEquals(result.invoicesCreated, 1);
  assertEquals(created.map((c) => c.parent_id), ["parent-b"]);
});
