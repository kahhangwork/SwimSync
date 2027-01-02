import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

const { repo, rpc } = vi.hoisted(() => ({
  repo: { updateInvoiceReminded: vi.fn(), fetchReferralSwitch: vi.fn() },
  rpc: { changeInvoiceDueDate: vi.fn(), confirmInvoicePaid: vi.fn(), emailRewardEarnedBy: vi.fn() },
}));
vi.mock("../dao/invoices.repo", () => repo);
vi.mock("../dao/invoices.rpc", () => rpc);
const pages = vi.hoisted(() => ({
  fetchInvoicePage: vi.fn<(query: InvoiceQuery) => Promise<InvoicePage>>(),
  fetchInvoiceChoices: vi.fn(),
}));
vi.mock("../dao/invoicePage.rpc", () => pages);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useInvoiceList test reached the real supabase client");
});

import { useInvoiceList } from "./useInvoiceList";
import { outstandingSummary } from "./invoiceRows";
import type { InvoicePage, InvoiceQuery, InvoiceRow } from "../types";

function invoice(index: number): InvoiceRow {
  return {
    id: `inv-${index}`, billing_month: "2026-11", status: "outstanding",
    due_date: "2026-12-10", is_overdue: false, reminded_at: null, paid_claimed_at: null, not_received_at: null,
    reference_number: `INV-${index}`, public_token: "tok",
    gross_amount: 100, net_amount: 100, package_applied: 0, referral_discount: 0, credit_applied: 0, balance_adjustment: 0,
    parent_name: "Mrs Tan", student_names: "Ben, Bea", student_name_list: ["Ben", "Bea"],
    due_date_changes: [], raw_phone: null, wa_number: null,
  };
}

const open = Array.from({ length: 1001 }, (_, index) => invoice(index + 1));
const summary = outstandingSummary(open);
const tags = ["Outstanding", "Overdue", "Claimed"];

function page(rows: InvoiceRow[], offset = 0, total = rows.length) {
  return { rows, offset, total, scopeTotal: 1002, revision: "one", summary };
}

beforeEach(() => {
  pages.fetchInvoicePage.mockResolvedValue(page([invoice(1)]));
  rpc.changeInvoiceDueDate.mockImplementation(() => undefined);
});

async function mountedList() {
  const h = renderHook(() => useInvoiceList());
  await waitFor(() => expect(h.result.current.loading).toBe(false));
  return h;
}

describe("invoice server results", () => {
  it("hides stale totals during a new search and after an error", async () => {
    const { result } = await mountedList();
    expect(result.current.summaryKnown).toBe(true);
    pages.fetchInvoicePage.mockRejectedValueOnce(new Error("Access denied"));
    act(() => result.current.setSearch("Ben"));
    expect(result.current.summaryKnown).toBe(false);
    await waitFor(() => expect(result.current.error).toBe("Access denied"));
    expect(result.current.summaryKnown).toBe(false);
  });

  it("keeps the selected child in every CSV batch and refuses a partial download", async () => {
    const { result } = await mountedList();
    pages.fetchInvoicePage.mockImplementation(async ({ limit, offset }) => {
      if (offset === 1000) throw new Error("Access denied");
      return page(open.slice(0, limit), 0, open.length);
    });
    await act(async () => result.current.setFilters({ student_names: ["child-id"] }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    try {
      await act(async () => result.current.handleExportCsv());
      for (const offset of [0, 1000]) {
        expect(pages.fetchInvoicePage).toHaveBeenCalledWith(expect.objectContaining({
          offset, limit: 1000, filters: { student_names: ["child-id"] },
        }));
      }
      expect(result.current.exportNotice).toBeTruthy();
      expect(click).not.toHaveBeenCalled();
    } finally {
      click.mockRestore();
    }
  });

  it("shows the search-wide summary and requests all open tags under Outstanding", async () => {
    const { result } = await mountedList();
    expect(result.current.summary).toEqual(summary);
    await act(async () => result.current.setStatusFilter("Outstanding"));
    expect(pages.fetchInvoicePage).toHaveBeenLastCalledWith(expect.objectContaining({ filters: { status: tags } }));
  });

  it("loads the entire reminder queue on demand for the child search alone, without parents who say they paid", async () => {
    const start = pages.fetchInvoicePage.mock.calls.length;
    const { result } = await mountedList();
    act(() => {
      result.current.setSearchField("student");
      result.current.setSearch("Ben");
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => result.current.setStatusFilter("Paid"));
    await act(async () => result.current.setFilters({ ...result.current.query.filters, parent_name: ["p1"] }));
    expect(result.current.query.filters).toEqual({ status: ["Paid"], parent_name: ["p1"] });
    expect(result.current.queueRows).toEqual([]);
    expect(pages.fetchInvoicePage.mock.calls.slice(start).some(([query]) => query.limit === 1000)).toBe(false);
    pages.fetchInvoicePage.mockResolvedValueOnce(page(open.slice(0, 1000), 0, 1001))
      .mockResolvedValueOnce(page(open.slice(1000), 1000, 1001));
    await act(async () => result.current.openQueue());
    for (const offset of [0, 1000]) {
      expect(pages.fetchInvoicePage).toHaveBeenCalledWith(expect.objectContaining({
        search: "Ben", searchField: "student", filters: { status: ["Outstanding", "Overdue"] }, offset, limit: 1000,
      }));
    }
    expect(result.current.queueOpen).toBe(true);
    expect(result.current.queueRows.map(row => row.id)).toEqual(open.map(row => row.id));
    expect(result.current.queueRows[1000].student_name_list).toEqual(["Ben", "Bea"]);
  });

  it("opens an empty queue when every parent who owes says they paid", async () => {
    const { result } = await mountedList();
    pages.fetchInvoicePage.mockResolvedValueOnce(page([]));
    await act(async () => result.current.openQueue());
    expect(result.current.queueError).toBeNull();
    expect(result.current.queueOpen).toBe(true);
    expect(result.current.queueRows).toEqual([]);
  });

  it("discards the first thousand reminders when the second batch fails", async () => {
    const { result } = await mountedList();
    pages.fetchInvoicePage.mockResolvedValueOnce(page(open.slice(0, 1000), 0, 1001))
      .mockRejectedValueOnce(new Error("Access denied"));
    await act(async () => result.current.openQueue());
    expect(result.current.queueError).toBeTruthy();
    expect(result.current.queueRows).toEqual([]);
    expect(result.current.queueOpen).toBe(false);
  });
});

describe("useInvoiceList.handleWhatsApp", () => {
  beforeEach(() => {
    const row = { ...invoice(1), wa_number: "6500000000" };
    pages.fetchInvoicePage.mockResolvedValue(page([row]));
    repo.updateInvoiceReminded.mockImplementation(async (id: string, stamp: string) => {
      pages.fetchInvoicePage.mockResolvedValue({
        ...page([{ ...row, id, reminded_at: stamp }]), revision: "two",
      });
      return { error: null };
    });
    const chat = vi.spyOn(window, "open").mockReturnValue(null);
    return () => chat.mockRestore();
  });

  it("refreshes the page revision after stamping a reminder from the row", async () => {
    const { result } = await mountedList();
    expect(result.current.page?.revision).toBe("one");
    await act(() => result.current.handleWhatsApp(result.current.visible[0], "Swim"));
    expect(result.current.visible[0].reminded_at).toBeTruthy();
    expect(result.current.page?.revision).toBe("two");
  });

  it("keeps the queue open after a chat and refreshes the page on close", async () => {
    const { result } = await mountedList();
    await act(() => result.current.openQueue());
    const start = pages.fetchInvoicePage.mock.calls.length;
    await act(() => result.current.handleWhatsApp(result.current.queueRows[0], "Swim"));
    expect(result.current.queueOpen).toBe(true);
    expect(result.current.queueRows[0].reminded_at).toBeTruthy();
    expect(pages.fetchInvoicePage.mock.calls.length - start).toBe(0);
    await act(async () => result.current.closeQueue());
    expect(result.current.queueOpen).toBe(false);
    expect(result.current.page?.revision).toBe("two");
  });
});

async function mountedWithTarget() {
  const h = await mountedList();
  act(() => h.result.current.openChangeDue(h.result.current.invoices[0]));
  return h;
}

describe("useInvoiceList.handleChangeDue", () => {
  it("a success refetches and shows the database's due date and overdue flag", async () => {
    const fetches = pages.fetchInvoicePage.mock.calls.length;
    const changes = rpc.changeInvoiceDueDate.mock.calls.length;
    const h = await mountedWithTarget();
    rpc.changeInvoiceDueDate.mockResolvedValue({ error: null });
    pages.fetchInvoicePage.mockResolvedValue(page([{ ...invoice(1), due_date: "2026-12-01", is_overdue: true }]));
    await act(() => h.result.current.handleChangeDue("2026-12-31", "Family asked"));
    expect(rpc.changeInvoiceDueDate.mock.calls.slice(changes)).toContainEqual(["inv-1", "2026-12-31", "Family asked"]);
    expect(pages.fetchInvoicePage.mock.calls.length - fetches).toBe(2);
    expect(h.result.current.invoices[0]).toMatchObject({ due_date: "2026-12-01", is_overdue: true });
    expect(h.result.current.dueTarget).toBeNull();
    expect(h.result.current.dueError).toBeNull();
  });

  it("a refusal is shown verbatim, the modal stays open and nothing is refetched", async () => {
    const fetches = pages.fetchInvoicePage.mock.calls.length;
    const h = await mountedWithTarget();
    rpc.changeInvoiceDueDate.mockResolvedValue({ error: { message: "A paid invoice has no due date to change." } });
    await act(() => h.result.current.handleChangeDue("2026-12-31", "x"));
    expect(h.result.current.dueError).toBe("A paid invoice has no due date to change.");
    expect(h.result.current.dueTarget?.id).toBe("inv-1");
    expect(pages.fetchInvoicePage.mock.calls.length - fetches).toBe(1);
    expect(h.result.current.savingDue).toBe(false);
  });
});

describe("useInvoiceList.handleMarkPaid", () => {
  it("tracks concurrent payments independently and retains a refusal when the other row reloads", async () => {
    pages.fetchInvoicePage.mockResolvedValue(page([invoice(1), invoice(2)]));
    const { result } = await mountedList();
    let succeed!: () => void;
    let refuse!: () => void;
    const start = rpc.confirmInvoicePaid.mock.calls.length;
    rpc.confirmInvoicePaid.mockImplementation((id: string) => new Promise(resolve => {
      if (id === "inv-1") succeed = () => resolve({ error: null });
      else refuse = () => resolve({ error: { code: "P0001", message: "payment refused" } });
    }));
    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => { first = result.current.handleMarkPaid("inv-1"); });
    act(() => { second = result.current.handleMarkPaid("inv-2"); });
    expect(result.current.markingPaid).toEqual(new Set(["inv-1", "inv-2"]));
    expect(rpc.confirmInvoicePaid.mock.calls.slice(start)).toEqual([["inv-1"], ["inv-2"]]);
    await act(async () => { refuse(); await second; });
    expect(result.current.markingPaid).toEqual(new Set(["inv-1"]));
    expect(result.current.payErrors.get("inv-2")).toBe("Not marked paid: payment refused.");
    pages.fetchInvoicePage.mockResolvedValue(page([{ ...invoice(1), status: "paid" }, invoice(2)]));
    await act(async () => { succeed(); await first; });
    expect(result.current.markingPaid.size).toBe(0);
    expect(result.current.invoices.map(row => row.status)).toEqual(["paid", "outstanding"]);
    expect(result.current.payErrors).toEqual(new Map([["inv-2", "Not marked paid: payment refused."]]));
  });

  it("keeps the payment refusal visible after reloading the same query", async () => {
    const { result } = await mountedList();
    rpc.confirmInvoicePaid.mockResolvedValue({ error: { code: "P0001", message: "payment refused" } });
    await act(() => result.current.handleMarkPaid("inv-1"));
    const refusal = result.current.payErrors.get("inv-1");
    expect(refusal).toBe("Not marked paid: payment refused.");
    pages.fetchInvoicePage.mockResolvedValue({ ...page([invoice(1)]), revision: "two" });
    await act(async () => result.current.load());
    expect(result.current.page?.revision).toBe("two");
    expect(result.current.payErrors.get("inv-1")).toBe(refusal);
  });

  it.each([
    ["on", { data: { tenants: { referral_invoice_enabled: true } } }, null, [["inv-1"]]],
    ["off", { data: { tenants: { referral_invoice_enabled: false } } }, null, []],
    ["unreadable", { data: null, error: { message: "down" } }, null, []],
    ["on, but the payment was refused", { data: { tenants: { referral_invoice_enabled: true } } }, { code: "P0001", message: "no" }, []],
  ])("the family who referred them is emailed only when invoice discounts are on: %s", async (_name, answer, error, sent) => {
    rpc.emailRewardEarnedBy.mockReset().mockResolvedValue({ error: null });
    repo.fetchReferralSwitch.mockReset().mockResolvedValue(answer);
    const { result } = await mountedList();
    rpc.confirmInvoicePaid.mockResolvedValue({ error });
    await act(() => result.current.handleMarkPaid("inv-1"));
    expect(rpc.emailRewardEarnedBy.mock.calls).toEqual(sent);
  });

  it("an email that fails never makes a saved payment look unsaved", async () => {
    repo.fetchReferralSwitch.mockReset().mockRejectedValue(new Error("down"));
    const { result } = await mountedList();
    rpc.confirmInvoicePaid.mockResolvedValue({ error: null });
    await act(() => result.current.handleMarkPaid("inv-1"));
    expect(result.current.payErrors.size).toBe(0);
    expect(result.current.rewardEmailFailed).toBe(true);
  });

  it.each([
    ["the settings can't be read", { data: null, error: { message: "down" } }, { error: null }, true],
    ["the email is refused", { data: { tenants: { referral_invoice_enabled: true } }, error: null }, { error: { message: "500" } }, true],
    ["the email service turned it down", { data: { tenants: { referral_invoice_enabled: true } }, error: null }, { data: { sent: false }, error: null }, true],
    ["the payment earned nobody a reward", { data: { tenants: { referral_invoice_enabled: true } }, error: null }, { data: { sent: false, reason: "no reward earned" }, error: null }, false],
    ["the school has turned referrals off", { data: { tenants: { referral_invoice_enabled: true } }, error: null }, { data: { sent: false, reason: "referrals are off" }, error: null }, false],
    ["it was sent", { data: { tenants: { referral_invoice_enabled: true } }, error: null }, { error: null }, false],
    ["invoice discounts are off", { data: { tenants: { referral_invoice_enabled: false } }, error: null }, { error: { message: "500" } }, false],
  ])("the page says so when the reward email wasn't sent: %s", async (_name, answer, sent, failed) => {
    repo.fetchReferralSwitch.mockReset().mockResolvedValue(answer);
    rpc.emailRewardEarnedBy.mockReset().mockResolvedValue(sent);
    const { result } = await mountedList();
    rpc.confirmInvoicePaid.mockResolvedValue({ error: null });
    await act(() => result.current.handleMarkPaid("inv-1"));
    expect(result.current.rewardEmailFailed).toBe(failed);
  });

  it("a refusal names the invoice and the reason, and the invoice stays outstanding", async () => {
    const h = await mountedList();
    rpc.confirmInvoicePaid.mockResolvedValue({ error: { code: "P0001", message: "invoice is already paid" } });
    await act(() => h.result.current.handleMarkPaid("inv-1"));
    expect(h.result.current.payErrors.get("inv-1")).toBe("Not marked paid: invoice is already paid.");
    expect(h.result.current.invoices[0].status).toBe("outstanding");
    expect(h.result.current.markingPaid.size).toBe(0);
  });

  it("a dropped connection does not claim the payment failed", async () => {
    const h = await mountedList();
    rpc.confirmInvoicePaid.mockResolvedValue({ error: { code: "", message: "TypeError: Failed to fetch" } });
    await act(() => h.result.current.handleMarkPaid("inv-1"));
    expect(h.result.current.payErrors.get("inv-1")).toMatch(/Could not reach the server\. Reload to see whether/);
  });

  it("a successful retry clears the message", async () => {
    const h = await mountedList();
    rpc.confirmInvoicePaid.mockResolvedValue({ error: { code: "P0001", message: "x" } });
    await act(() => h.result.current.handleMarkPaid("inv-1"));
    expect(h.result.current.payErrors.has("inv-1")).toBe(true);
    const start = pages.fetchInvoicePage.mock.calls.length;
    pages.fetchInvoicePage.mockResolvedValue(page([{ ...invoice(1), status: "paid" }]));
    rpc.confirmInvoicePaid.mockResolvedValue({ error: null });
    await act(() => h.result.current.handleMarkPaid("inv-1"));
    expect(pages.fetchInvoicePage.mock.calls.length - start).toBe(1);
    expect(h.result.current.payErrors.has("inv-1")).toBe(false);
    expect(h.result.current.invoices[0].status).toBe("paid");
  });
});
