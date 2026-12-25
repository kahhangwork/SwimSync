import { describe, expect, it, vi } from "vitest";
import type { InvoiceQuery } from "../types";
import { fetchInvoiceChoices, fetchInvoicePage } from "./invoicePage.rpc";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase", () => ({ supabase: { rpc } }));

const query: InvoiceQuery = {
  offset: 2, limit: 1, search: "Sam", searchField: "student",
  sort: { key: "due_date", dir: "desc" }, filters: { status: ["Paid"] },
};
const line = {
  student_id: "00000000-0000-0000-0000-000000000002",
  student_name: "Sam", students: null,
};
const change = {
  old_due_date: "2026-12-12", new_due_date: "2026-12-14", reason: "",
  changed_at: "2026-12-11T17:00:00.123456+00:00", profiles: null,
};
const invoice = {
  id: "00000000-0000-0000-0000-000000000001",
  gross_amount: 80, package_applied: 20, referral_discount: 0, credit_applied: 5, balance_adjustment: 0, net_amount: 55,
  status: "paid", billing_month: "2026-11", due_date: "2026-12-14", is_overdue: false,
  reminded_at: change.changed_at, paid_claimed_at: null, not_received_at: null,
  reference_number: "INV-2026-0001", public_token: "a".repeat(32),
  parents: { profiles: { full_name: "Mum", phone: null } },
  invoice_items: [line, { student_id: "00000000-0000-0000-0000-000000000003",
    student_name: null, students: { full_name: "Lee" } }],
  invoice_due_date_changes: [change],
};
const summary = {
  total: { invoices: 5, amount: 425.5 }, overdue: { invoices: 1, amount: 25.5 },
  claimed: { invoices: 0, amount: 0 },
};
const page = { rows: [invoice], total: 3, scopeTotal: 9, offset: 2, revision: "a".repeat(64), summary };

describe("invoice_table", () => {
  it("keeps sibling names, history and search totals even on a filtered paid page", async () => {
    rpc.mockResolvedValueOnce({ data: page });
    await expect(fetchInvoicePage(query)).resolves.toMatchObject({
      ...page, rows: [{ parent_name: "Mum", student_name_list: ["Sam", "Lee"],
        due_date_changes: [{ changed_by_name: null, changed_at: change.changed_at }] }],
    });
    expect(rpc).toHaveBeenCalledWith("invoice_table", { p_query: query, p_column: "" });
  });

  it.each([null, { profiles: null }])("allows hidden parent data %j and empty lines", async (parents) => {
    rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ ...invoice, parents, invoice_items: [] }] } });
    await expect(fetchInvoicePage(query)).resolves.toMatchObject({ rows: [{ parent_name: "—", student_names: "—" }] });
  });

  it.each([
    { id: "bad" }, { billing_month: "2026-13" }, { reference_number: "" }, { public_token: null },
    { gross_amount: "80" }, { package_applied: -1 }, { credit_applied: 0.001 }, { referral_discount: -1 }, { referral_discount: undefined },
    { balance_adjustment: null }, { net_amount: Infinity }, { status: "claimed" },
    { due_date: "2026-02-30" }, { is_overdue: 1 }, { reminded_at: "2026-12-01" }, { paid_claimed_at: undefined },
    { not_received_at: undefined }, { not_received_at: "2026-12-01" },
    { parents: undefined }, { parents: {} }, { parents: { profiles: { full_name: "Mum" } } },
    { parents: { profiles: { phone: null } } }, { invoice_items: undefined },
    { invoice_items: [{ ...line, student_id: null }] }, { invoice_items: [{ ...line, students: undefined }] },
    { invoice_items: [{ ...line, student_name: undefined }] }, { invoice_items: [{ ...line, students: {} }] },
    { invoice_due_date_changes: null },
    ...[{ old_due_date: null }, { new_due_date: "bad" }, { changed_at: "2026-12-01" },
      { reason: null }, { profiles: undefined }, { profiles: {} }]
      .map((patch) => ({ invoice_due_date_changes: [{ ...change, ...patch }] })),
  ])("rejects incomplete hydration %j", async (patch) => {
    rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ ...invoice, ...patch }] } });
    await expect(fetchInvoicePage(query)).rejects.toThrow(/invoice/i);
  });

  it.each([null, { ...summary, total: undefined }, { ...summary, overdue: { invoices: -1, amount: 0 } },
    { ...summary, claimed: { invoices: 0, amount: "0" } }])("rejects invalid summary %j", async (summary) => {
    rpc.mockResolvedValueOnce({ data: { ...page, summary } });
    await expect(fetchInvoicePage(query)).rejects.toThrow(/invoice/i);
  });

  it("rejects a short page and propagates server errors", async () => {
    rpc.mockResolvedValueOnce({ data: { ...page, rows: [] } }).mockResolvedValueOnce({ error: { message: "denied" } });
    await expect(fetchInvoicePage(query)).rejects.toThrow(/table/i);
    await expect(fetchInvoicePage(query)).rejects.toThrow("denied");
  });

  it("loads blank choices but rejects missing values and labels", async () => {
    const choices = { ...page, rows: [{ value: null, label: "(Blanks)" }] };
    rpc.mockResolvedValueOnce({ data: choices });
    await expect(fetchInvoiceChoices(query, "student_names")).resolves.toEqual(choices);
    expect(rpc).toHaveBeenCalledWith("invoice_table", { p_query: query, p_column: "student_names" });
    for (const row of [{ label: "Sam" }, { value: null }]) {
      rpc.mockResolvedValueOnce({ data: { ...choices, rows: [row] } });
      await expect(fetchInvoiceChoices(query, "student_names")).rejects.toThrow(/invoice/i);
    }
  });
});
