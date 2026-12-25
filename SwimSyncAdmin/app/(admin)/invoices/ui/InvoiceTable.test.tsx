import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { InvoiceTable } from "./InvoiceTable";
import type { InvoiceRow } from "../types";


type Props = ComponentProps<typeof InvoiceTable>;

const STAMP = "2026-09-30T17:30:00Z";

function inv(over: Partial<InvoiceRow> = {}): InvoiceRow {
  return {
    id: "inv-1",
    billing_month: "2026-09",
    gross_amount: 120,
    package_applied: 15,
    referral_discount: 0,
    credit_applied: 20,
    balance_adjustment: 0,
    net_amount: 85,
    status: "outstanding",
    parent_name: "Alice Tan",
    student_names: "Ben Tan",
    reference_number: "INV-2026-0001",
    public_token: "tok-1",
    reminded_at: null,
    paid_claimed_at: null,
    not_received_at: null,
    due_date: "2026-11-26",
    is_overdue: false,
    due_date_changes: [],
    wa_number: "6591234567",
    raw_phone: "91234567",
    student_name_list: ["Ben Tan"],
    ...over,
  };
}

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    loading: false,
    loadError: null,
    visible: [inv()],
    sort: { key: null, dir: "asc", toggle: vi.fn(), apply: (r) => [...r] },
    markingPaid: new Set(),
    payErrors: new Map(),
    copiedLink: null,
    canChangeDue: true,
    onNotReceived: vi.fn(),
    onMarkPaid: vi.fn(),
    onWhatsApp: vi.fn(),
    onCopyLink: vi.fn(),
    onChangeDue: vi.fn(),
    ...over,
  };
  const { unmount, rerender } = render(<InvoiceTable {...props} />);
  return { ...props, unmount, reload: (loading: boolean) => rerender(<InvoiceTable {...props} loading={loading} />) };
}

function bodyRows() {
  return screen.getAllByRole("row").slice(1);
}

function details(row: HTMLElement): string {
  const info = within(row).queryByRole("button", { name: /^Details: / });
  if (!info) return "";
  fireEvent.click(info);
  const text = row.querySelector("[data-cell-details]")!.textContent!;
  fireEvent.click(info);
  return text;
}

function cells(row: HTMLElement) {
  return within(row).getAllByRole("cell");
}

describe("InvoiceTable", () => {
  it("Package and Credit are each a −S$ deduction in their own column", () => {
    setup({
      visible: [
        inv({ id: "inv-1" }),
        inv({ id: "inv-2", package_applied: 0, credit_applied: 0, net_amount: 120 }),
      ],
    });
    const [withBoth, withNone] = bodyRows();
    const a = cells(withBoth);
    expect(a[3].textContent).toBe("S$120.00");
    expect(a[4].textContent).toBe("−S$15.00");
    expect(a[5].textContent).toBe("−S$20.00");
    expect(a[6].textContent).toBe("S$85.00");
    const b = cells(withNone);
    expect(b[4].textContent).toBe("—");
    expect(b[5].textContent).toBe("—");
  });

  it("a referral discount is one press away beside Gross, and only when there is one", () => {
    setup({ visible: [inv({ id: "inv-1", referral_discount: 25.5 }), inv({ id: "inv-2" })] });
    const buttons = bodyRows().map((r) => within(cells(r)[3]).queryByRole("button", { name: /^Details: gross/ }));
    expect([buttons[0] !== null, buttons[1]]).toEqual([true, null]);
    fireEvent.click(buttons[0]!);
    expect(screen.getByText("Referral discount: −S$25.50")).toBeTruthy();
  });

  it("the status chip reads Outstanding or Paid", () => {
    setup({
      visible: [inv({ id: "inv-1" }), inv({ id: "inv-2", status: "paid" })],
    });
    const [o, p] = bodyRows();
    expect(cells(o)[8].textContent).toBe("Outstanding");
    expect(cells(p)[8].textContent).toBe("Paid");
  });

  it("a claimed outstanding invoice reads Claimed, with the parent's date one click away", () => {
    setup({
      visible: [inv({ id: "inv-1", paid_claimed_at: "2026-10-01T02:00:00Z" })],
    });
    const [c] = bodyRows();
    expect(within(c).getByText("Claimed")).toBeTruthy();
    expect(within(c).queryByText("Outstanding")).toBeNull();
    expect(details(c)).toContain("Parent says paid 01/10/2026");
  });

  it("Mark paid appears only on outstanding rows", () => {
    setup({
      visible: [inv({ id: "inv-1" }), inv({ id: "inv-2", status: "paid" })],
    });
    const [o, p] = bodyRows();
    expect(within(o).getByRole("button", { name: /Mark paid/ })).toBeTruthy();
    expect(within(p).queryByRole("button", { name: /Mark paid/ })).toBeNull();
    expect(within(p).queryAllByRole("button")).toEqual([]);
  });

  it("Mark paid asks first, naming that row's parent and amount, and saves only on yes", () => {
    const props = setup({
      visible: [
        inv({ id: "inv-1", parent_name: "Alice Tan" }),
        inv({ id: "inv-2", parent_name: "Chen Wei" }),
        inv({ id: "inv-3", parent_name: "Dana Lim" }),
      ],
    });
    const markSecond = () => fireEvent.click(within(bodyRows()[1]).getByRole("button", { name: "Mark paid" }));
    markSecond();
    const ask = screen.getByRole("heading", { name: "Confirm payment received?" }).closest(".max-w-md")!;
    expect(ask.textContent).toContain("Chen Wei paid S$85.00 for Sept 2026 (INV-2026-0001).");
    fireEvent.click(screen.getByRole("button", { name: "Not yet" }));
    expect(screen.queryByRole("heading", { name: "Confirm payment received?" })).toBeNull();
    expect(props.onMarkPaid).not.toHaveBeenCalled();
    markSecond();
    fireEvent.click(screen.getByRole("button", { name: "Payment received" }));
    expect(screen.queryByRole("heading", { name: "Confirm payment received?" })).toBeNull();
    expect(props.onMarkPaid).toHaveBeenCalledTimes(1);
    expect(props.onMarkPaid).toHaveBeenCalledWith("inv-2");
  });

  it("waits for the list to reload before a yes, so the press is never lost", () => {
    const props = setup();
    fireEvent.click(screen.getByRole("button", { name: "Mark paid" }));
    props.reload(true);
    const yes = screen.queryByRole("button", { name: "Payment received" });
    if (yes) fireEvent.click(yes);
    expect(props.onMarkPaid).not.toHaveBeenCalled();
    props.reload(false);
    fireEvent.click(screen.getByRole("button", { name: "Payment received" }));
    expect(props.onMarkPaid).toHaveBeenCalledWith("inv-1");
  });

  it("a failed Mark paid says why in that row only", () => {
    setup({
      visible: [inv({ id: "inv-1" }), inv({ id: "inv-2" })],
      payErrors: new Map([["inv-2", "Not marked paid: invoice is already paid."]]),
    });
    const [other, failed] = bodyRows();
    expect(within(failed).getByRole("alert").textContent).toBe("Not marked paid: invoice is already paid.");
    expect(within(other).queryByRole("alert")).toBeNull();
  });

  it("while one row saves, only that row is busy", () => {
    setup({
      visible: [inv({ id: "inv-1" }), inv({ id: "inv-2" }), inv({ id: "inv-3" })],
      markingPaid: new Set(["inv-2"]),
    });
    const buttons = bodyRows().map(
      (r) => within(r).getAllByRole("button")[0] as HTMLButtonElement
    );
    expect(buttons.map((b) => b.textContent)).toEqual(["Mark paid", "Saving…", "Mark paid"]);
    expect(buttons.map((b) => b.disabled)).toEqual([false, true, false]);
  });

  it("the parent-claimed stamp is the SGT date, on outstanding rows only", () => {
    setup({
      visible: [
        inv({ id: "inv-1", paid_claimed_at: STAMP }),
        inv({ id: "inv-2", status: "paid", paid_claimed_at: STAMP }),
        inv({ id: "inv-3" }),
      ],
    });
    const [claimed, paid, unclaimed] = bodyRows();
    expect(details(claimed)).toBe("Parent says paid 01/10/2026");
    expect(details(paid)).toBe("");
    expect(details(unclaimed)).toBe("");
  });

  it("the chat-opened stamp is the SGT date, on outstanding rows only", () => {
    setup({
      visible: [
        inv({ id: "inv-1", reminded_at: STAMP }),
        inv({ id: "inv-2", status: "paid", reminded_at: STAMP }),
        inv({ id: "inv-3" }),
      ],
    });
    const [reminded, paid, never] = bodyRows();
    expect(details(reminded)).toBe("WhatsApp chat opened 01/10/2026");
    expect(details(paid)).toBe("");
    expect(details(never)).toBe("");
  });

  it("Mark paid is the one inline action; WhatsApp and Copy link sit in the row menu", () => {
    setup({ visible: [inv()] });
    const row = bodyRows()[0];
    expect(within(row).getByRole("button", { name: /Mark paid/ })).toBeTruthy();
    expect(within(row).queryByRole("button", { name: /WhatsApp/ })).toBeNull();
    expect(within(row).queryByRole("button", { name: /Copy link/ })).toBeNull();
    fireEvent.click(within(row).getByRole("button", { name: "More actions" }));
    expect(within(row).getByRole("button", { name: /WhatsApp/ })).toBeTruthy();
    expect(within(row).getByRole("button", { name: /Copy link/ })).toBeTruthy();
  });

  it("WhatsApp and Copy link act on THAT row; only the copied row says so", () => {
    const rows = [
      inv({ id: "inv-1", parent_name: "Alice Tan" }),
      inv({ id: "inv-2", parent_name: "Chen Wei" }),
    ];
    const props = setup({ visible: rows, copiedLink: "inv-2" });
    const second = () => bodyRows()[1];
    fireEvent.click(within(second()).getByRole("button", { name: "More actions" }));
    fireEvent.click(within(second()).getByRole("button", { name: /WhatsApp/ }));
    fireEvent.click(within(second()).getByRole("button", { name: "More actions" }));
    fireEvent.click(within(second()).getByRole("button", { name: /Copy link/ }));
    expect(props.onWhatsApp).toHaveBeenCalledTimes(1);
    expect(props.onWhatsApp).toHaveBeenCalledWith(rows[1]);
    expect(props.onCopyLink).toHaveBeenCalledTimes(1);
    expect(props.onCopyLink).toHaveBeenCalledWith(rows[1]);
    expect(within(second()).getByText("link copied")).toBeTruthy();
    expect(within(bodyRows()[0]).queryByText("link copied")).toBeNull();
  });

  it("WhatsApp stays pressable after the chat-opened stamp, and names when it was opened", () => {
    const row0 = inv({ reminded_at: STAMP });
    const props = setup({ visible: [row0] });
    const row = bodyRows()[0];
    fireEvent.click(within(row).getByRole("button", { name: "More actions" }));
    const wa = within(row).getByRole("button", { name: /WhatsApp/ }) as HTMLButtonElement;
    expect(wa.disabled).toBe(false);
    expect(wa.title).toBe("Chat opened 01/10/2026");
    fireEvent.click(wa);
    expect(props.onWhatsApp).toHaveBeenCalledWith(row0);
  });

  it("no usable number reads 'no number', never a pressable WhatsApp", () => {
    const props = setup({ visible: [inv({ wa_number: null })] });
    const row = bodyRows()[0];
    fireEvent.click(within(row).getByRole("button", { name: "More actions" }));
    const wa = within(row).getByRole("button", { name: /no number/ }) as HTMLButtonElement;
    expect(wa.disabled).toBe(true);
    fireEvent.click(wa);
    expect(props.onWhatsApp).not.toHaveBeenCalled();
  });

  it("a failed load shows the error without reporting an empty result", () => {
    setup({ loadError: "boom", visible: [] });
    expect(screen.getByText(/Could not load the invoices: boom/)).toBeTruthy();
    expect(screen.queryByText("No invoices found.")).toBeNull();
  });

  it("loading and empty each have their own line", () => {
    const { unmount } = setup({ loading: true });
    expect(screen.getByText("Loading…")).toBeTruthy();
    expect(screen.queryByText("Alice Tan")).toBeNull();
    unmount();
    setup({ visible: [] });
    expect(screen.getByText("No invoices found.")).toBeTruthy();
  });

  it("an overdue row reads Overdue; a claimed one still reads Claimed (D4)", () => {
    setup({
      visible: [
        inv({ id: "a", parent_name: "Late Lee", is_overdue: true }),
        inv({ id: "b", parent_name: "Claimed Chan", is_overdue: true, paid_claimed_at: STAMP }),
        inv({ id: "c", parent_name: "Fresh Fong", is_overdue: false }),
      ],
    });
    const rowOf = (name: string) => screen.getByText(name).closest("tr")!;
    expect(within(rowOf("Late Lee")).queryByText("Overdue")).not.toBeNull();
    expect(within(rowOf("Claimed Chan")).queryByText("Claimed")).not.toBeNull();
    expect(within(rowOf("Claimed Chan")).queryByText("Overdue")).toBeNull();
    expect(within(rowOf("Fresh Fong")).queryByText("Outstanding")).not.toBeNull();
  });

  it("the main button follows the status, and an overdue row keeps Mark paid in its menu", () => {
    const rows = [
      inv({ id: "a", parent_name: "Late Lee", is_overdue: true }),
      inv({ id: "b", parent_name: "Claimed Chan", is_overdue: true, paid_claimed_at: STAMP }),
      inv({ id: "c", parent_name: "No Phone Ng", is_overdue: true, wa_number: null }),
      inv({ id: "d", parent_name: "Fresh Fong" }),
      inv({ id: "e", parent_name: "Paid Pang", status: "paid" }),
    ];
    const props = setup({ visible: rows });
    const main = bodyRows().map((r) => within(cells(r)[9]).queryAllByRole("button")[0]?.textContent ?? cells(r)[9].textContent);
    expect(main).toEqual(["Send reminder", "Confirm payment", "Mark paid", "Mark paid", "—"]);
    fireEvent.click(within(bodyRows()[1]).getByRole("button", { name: "Confirm payment" }));
    fireEvent.click(screen.getByRole("button", { name: "Payment received" }));
    expect(props.onMarkPaid).toHaveBeenLastCalledWith("b");
    fireEvent.click(within(bodyRows()[0]).getByRole("button", { name: "Send reminder" }));
    expect(props.onWhatsApp).toHaveBeenLastCalledWith(rows[0]);
    fireEvent.click(within(bodyRows()[0]).getByRole("button", { name: "More actions" }));
    fireEvent.click(within(bodyRows()[0]).getByRole("button", { name: "Mark paid" }));
    fireEvent.click(screen.getByRole("button", { name: "Payment received" }));
    expect(props.onMarkPaid).toHaveBeenLastCalledWith("a");
    expect(props.onWhatsApp).toHaveBeenCalledTimes(1);
  });

  it("the Due column shows the stored date, day and month", () => {
    setup({ visible: [inv({ due_date: "2026-12-03" })] });
    expect(screen.getByText("3 Dec")).toBeTruthy();
  });

  it("a moved due date lists every move in the details; an unmoved one has no details", () => {
    setup({
      visible: [
        inv({
          id: "moved",
          due_date: "2026-12-10",
          due_date_changes: [
            { old_due_date: "2026-11-20", new_due_date: "2026-12-03", reason: "", changed_at: "2026-11-18T02:00:00Z", changed_by_name: "Sam Lee" },
            { old_due_date: "2026-12-03", new_due_date: "2026-12-10", reason: "Away", changed_at: "2026-11-19T02:00:00Z", changed_by_name: null },
          ],
        }),
        inv({ id: "plain", parent_name: "Carol" }),
      ],
    });
    expect(details(bodyRows()[0])).toBe(
      "Due date moved 18/11/2026: 20 Nov → 3 Dec by Sam LeeDue date moved 19/11/2026: 3 Dec → 10 Dec by an admin — Away"
    );
    expect(details(bodyRows()[1])).toBe("");
  });

  it("each student has a line of their own in one invoice row", () => {
    setup({ visible: [inv({ student_names: "Ben Tan, Amy Tan", student_name_list: ["Ben Tan", "Amy Tan"] })] });
    expect(bodyRows()).toHaveLength(1);
    expect([...cells(bodyRows()[0])[1].children].map((c) => c.textContent)).toEqual(["Ben Tan", "Amy Tan"]);
  });

  it("Change due date sits in the row menu, acts on THAT row, and only for billing edit", () => {
    const onChangeDue = vi.fn();
    const { unmount } = setup({
      onChangeDue,
      visible: [inv({ id: "a", parent_name: "Ann" }), inv({ id: "b", parent_name: "Bo" })],
    });
    const row = screen.getByText("Bo").closest("tr")!;
    fireEvent.click(within(row).getByRole("button", { name: "More actions" }));
    fireEvent.click(within(row).getByRole("button", { name: "Change due date" }));
    expect(onChangeDue).toHaveBeenCalledWith(expect.objectContaining({ id: "b" }));
    unmount();

    setup({ canChangeDue: false });
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.queryByRole("button", { name: "Change due date" })).toBeNull();
  });

  it("a paid row offers no Change due date", () => {
    setup({ visible: [inv({ status: "paid" })] });
    expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
  });
});

it("offers Not received only beside Confirm payment, on that row, and only to a role that may use it", () => {
  const visible = [inv({ id: "a", paid_claimed_at: STAMP }), inv({ id: "b" }), inv({ id: "c", status: "paid", paid_claimed_at: STAMP })];
  const props = setup({ visible });
  const buttons = screen.getAllByRole("button", { name: "Not received" });
  expect(buttons).toHaveLength(1);
  fireEvent.click(buttons[0]);
  expect(props.onNotReceived).toHaveBeenCalledWith(visible[0]);
  props.unmount();
  setup({ visible, onNotReceived: undefined });
  expect(screen.queryByRole("button", { name: "Not received" })).toBeNull();
});

it("keeps the date the money was not received beside the status until the invoice is paid", () => {
  setup({ visible: [inv({ id: "a", not_received_at: STAMP }), inv({ id: "b", status: "paid", not_received_at: STAMP })] });
  const [open, paid] = bodyRows();
  expect(cells(open)[8].textContent).toBe("OutstandingNot received, 1 Oct");
  expect(cells(paid)[8].textContent).toBe("Paid");
});
