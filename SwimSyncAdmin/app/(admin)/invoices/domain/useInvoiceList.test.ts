import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

const { repo, rpc } = vi.hoisted(() => ({
  repo: { fetchInvoices: vi.fn(), updateInvoiceReminded: vi.fn() },
  rpc: { changeInvoiceDueDate: vi.fn(), confirmInvoicePaid: vi.fn() },
}));
vi.mock("../dao/invoices.repo", () => repo);
vi.mock("../dao/invoices.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useInvoiceList test reached the real supabase client");
});

import { useInvoiceList } from "./useInvoiceList";

function row(dueDate: string, isOverdue: boolean) {
  return {
    id: "inv-1",
    billing_month: "2026-11",
    gross_amount: "100.00",
    package_applied: "0",
    credit_applied: "0",
    balance_adjustment: "0",
    net_amount: "100.00",
    status: "outstanding",
    reference_number: "INV-1",
    public_token: "tok",
    reminded_at: null,
    paid_claimed_at: null,
    due_date: dueDate,
    is_overdue: isOverdue,
    parents: { profiles: { full_name: "Mrs Tan", phone: "91234567" } },
    invoice_items: [{ student_name: "Ben", students: null }],
    invoice_due_date_changes: [],
  };
}

beforeEach(() => {
  repo.fetchInvoices.mockResolvedValue({ data: [row("2026-12-10", false)], error: null });
  rpc.changeInvoiceDueDate.mockImplementation(() => undefined);
});

async function mountedWithTarget() {
  const h = renderHook(() => useInvoiceList());
  await waitFor(() => expect(h.result.current.loading).toBe(false));
  act(() => h.result.current.openChangeDue(h.result.current.invoices[0]));
  return h;
}

describe("useInvoiceList.handleChangeDue", () => {
  it("a success refetches and shows the database's due date and overdue flag", async () => {
    const fetches = repo.fetchInvoices.mock.calls.length;
    const changes = rpc.changeInvoiceDueDate.mock.calls.length;
    const h = await mountedWithTarget();
    rpc.changeInvoiceDueDate.mockResolvedValue({ error: null });
    repo.fetchInvoices.mockResolvedValue({ data: [row("2026-12-01", true)], error: null });
    await act(() => h.result.current.handleChangeDue("2026-12-31", "Family asked"));
    expect(rpc.changeInvoiceDueDate.mock.calls.slice(changes)).toContainEqual(["inv-1", "2026-12-31", "Family asked"]);
    expect(repo.fetchInvoices.mock.calls.length - fetches).toBe(2);
    expect(h.result.current.invoices[0]).toMatchObject({ due_date: "2026-12-01", is_overdue: true });
    expect(h.result.current.dueTarget).toBeNull();
    expect(h.result.current.dueError).toBeNull();
  });

  it("a refusal is shown verbatim, the modal stays open and nothing is refetched", async () => {
    const fetches = repo.fetchInvoices.mock.calls.length;
    const h = await mountedWithTarget();
    rpc.changeInvoiceDueDate.mockResolvedValue({ error: { message: "A paid invoice has no due date to change." } });
    await act(() => h.result.current.handleChangeDue("2026-12-31", "x"));
    expect(h.result.current.dueError).toBe("A paid invoice has no due date to change.");
    expect(h.result.current.dueTarget?.id).toBe("inv-1");
    expect(repo.fetchInvoices.mock.calls.length - fetches).toBe(1);
    expect(h.result.current.savingDue).toBe(false);
  });
});

describe("useInvoiceList.handleMarkPaid", () => {
  async function mounted() {
    const h = renderHook(() => useInvoiceList());
    await waitFor(() => expect(h.result.current.loading).toBe(false));
    return h;
  }

  it("a refusal names the invoice and the reason, and the invoice stays outstanding", async () => {
    const h = await mounted();
    rpc.confirmInvoicePaid.mockResolvedValue({ error: { code: "P0001", message: "invoice is already paid" } });
    await act(() => h.result.current.handleMarkPaid("inv-1"));
    expect(h.result.current.payError).toEqual({ invoiceId: "inv-1", message: "Not marked paid: invoice is already paid." });
    expect(h.result.current.invoices[0].status).toBe("outstanding");
    expect(h.result.current.markingPaid).toBeNull();
  });

  it("a dropped connection does not claim the payment failed", async () => {
    const h = await mounted();
    rpc.confirmInvoicePaid.mockResolvedValue({ error: { code: "", message: "TypeError: Failed to fetch" } });
    await act(() => h.result.current.handleMarkPaid("inv-1"));
    expect(h.result.current.payError?.message).toMatch(/Could not reach the server\. Reload to see whether/);
  });

  it("a successful retry clears the message", async () => {
    const h = await mounted();
    rpc.confirmInvoicePaid.mockResolvedValue({ error: { code: "P0001", message: "x" } });
    await act(() => h.result.current.handleMarkPaid("inv-1"));
    expect(h.result.current.payError).not.toBeNull();
    rpc.confirmInvoicePaid.mockResolvedValue({ error: null });
    await act(() => h.result.current.handleMarkPaid("inv-1"));
    expect(h.result.current.payError).toBeNull();
    expect(h.result.current.invoices[0].status).toBe("paid");
  });
});
