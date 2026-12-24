import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { PendingPanel } from "./PendingPanel";
import type { PurchaseRecord as Purchase } from "../types";


const table = vi.hoisted(() => vi.fn());
vi.mock("../domain/usePurchaseTable", () => ({ usePurchaseTable: table }));

function purchase(over: Partial<Purchase>): Purchase {
  return {
    id: "p1",
    parent_id: "par1",
    parent_name: "Alice Tan",
    name: "10-lesson pack",
    category_name: null,
    lesson_count: 10,
    rate_per_lesson: 30,
    total_value: 300,
    amount_payable: 300,
    discount_amount: 0,
    value_remaining: 300,
    lessons_remaining: 10,
    status: "pending",
    confirmed_at: null,
    product_id: "prod1",
    requested_at: "2026-09-10T02:00:00Z",
    start_date: null,
    expires_on: null, no_expiry: false,
    holiday_extension_days: 0,
    cancel_extension_days: 0,
    manual_extension_days: 0,
    reference_number: "PKG-2026-0001",
    offered_by: null,
    paid_claimed_at: null,
    not_received_at: null,
    superseded_by: null,
    refund: null,
    children: [],
    student_id: null,
    student_name: null,
    carried_over_start: null,
    carried_over_lessons: null,
    ...over,
  };
}

const ALICE = purchase({});
const BOB = purchase({
  id: "p2",
  parent_id: "par2",
  parent_name: "Bob Lim",
  reference_number: "PKG-2026-0002",
  amount_payable: 270,
  discount_amount: 30,
  requested_at: "2026-09-01T02:00:00Z",
  offered_by: "admin1",
  paid_claimed_at: "2026-09-02T02:00:00Z",
});
const OLD_OFFER = purchase({
  id: "p3",
  parent_name: "Carol Ng",
  reference_number: "PKG-2026-0003",
  status: "cancelled",
  superseded_by: "p1",
});

type Props = ComponentProps<typeof PendingPanel>;
function setup({ loading = false, pending = [BOB, ALICE], superseded = [], showSuperseded = false, error = null,
  total = pending.length + (showSuperseded ? superseded.length : 0), ...over }: Partial<Props> & {
  loading?: boolean; pending?: Purchase[]; superseded?: Purchase[]; showSuperseded?: boolean; total?: number; error?: string | null;
} = {}) {
  const sort = { key: "requested_at", dir: "asc", toggle: vi.fn() };
  const list = {
    query: { search: "", searchField: "all", filters: {}, offset: 0, limit: 50, sort },
    page: loading || error ? undefined : { rows: showSuperseded ? [...pending, ...superseded] : pending, total,
      scopeTotal: pending.length, summary: { pending: pending.length, superseded: superseded.length } },
    total, error, loading, pending: loading, sort, reload: vi.fn(), setOffset: vi.fn(), change: vi.fn(),
    clearAll: vi.fn(), setFilters: vi.fn(), loadChoices: vi.fn(async () => []),
    showSuperseded, toggleSuperseded: vi.fn(),
  };
  table.mockReturnValue(list);
  const props: Props = {
    refreshVersion: 0,
    canEdit: true,
    busy: false,
    setConfirming: vi.fn(),
    openNotReceived: vi.fn(),
    setCancelling: vi.fn(),
    ...over,
  };
  const utils = render(<PendingPanel {...props} />);
  return { props, list, ...utils };
}

const row = (name: string) => within(screen.getByText(name).closest("tr")!);
const bodyRows = () => screen.getAllByRole("row").slice(1);

describe("PendingPanel", () => {
  it("renders nothing when there is nothing to confirm", () => {
    const { container } = setup({ pending: [], superseded: [] });
    expect(container.innerHTML).toBe("");
  });

  it("each row shows parent, package, reference and the price the family pays", () => {
    setup();
    expect(screen.getByText("Waiting for you to confirm payment (2)")).toBeTruthy();
    const bob = row("Bob Lim");
    expect(bob.getByText("PKG-2026-0002")).toBeTruthy();
    expect(bob.getByText("10-lesson pack")).toBeTruthy();
    expect(bob.getByText("S$270.00")).toBeTruthy();
    expect(bob.getByText("−S$30.00")).toBeTruthy();
    expect(bob.queryByText("S$300.00")).toBeNull();
    expect(bob.getByText("Offer")).toBeTruthy();
    expect(bob.getByText("Claimed")).toBeTruthy();
    const alice = row("Alice Tan");
    expect(alice.getByText("PKG-2026-0001")).toBeTruthy();
    expect(alice.getByText("S$300.00")).toBeTruthy();
    expect(alice.queryByText("Offer")).toBeNull();
    expect(alice.queryByText("Claimed")).toBeNull();
  });

  it("a one-child package names its child and says it is not shared; a shared one has no details", () => {
    setup({ pending: [purchase({ student_id: "s1", student_name: "Mia" }), BOB] });
    expect(row("Alice Tan").getByText("Mia")).toBeTruthy();
    fireEvent.click(row("Alice Tan").getByRole("button", { name: "Details: Alice Tan" }));
    expect(row("Alice Tan").getByText("For this child only, not shared with siblings")).toBeTruthy();
    expect(row("Bob Lim").queryByRole("button", { name: /^Details: / })).toBeNull();
  });

  it("a missing reference shows a dash, not a blank", () => {
    setup({ pending: [purchase({ reference_number: null })] });
    expect(row("Alice Tan").getAllByRole("cell")[3].textContent).toBe("—");
  });

  it("the oldest request is first — the longest wait is served next", () => {
    setup();
    const [first, second] = bodyRows();
    expect(within(first).getByText("Bob Lim")).toBeTruthy();
    expect(within(second).getByText("Alice Tan")).toBeTruthy();
  });

  it("Payment received / Decline act on that row", () => {
    const { props } = setup();
    fireEvent.click(row("Alice Tan").getByRole("button", { name: "Payment received" }));
    expect(props.setConfirming).toHaveBeenCalledWith(ALICE);
    expect(row("Bob Lim").queryByRole("button", { name: "Decline" })).toBeNull();
    fireEvent.click(row("Bob Lim").getByRole("button", { name: "More actions" }));
    fireEvent.click(row("Bob Lim").getByRole("button", { name: "Decline" }));
    expect(props.setCancelling).toHaveBeenCalledWith(BOB);
    expect(props.setConfirming).toHaveBeenCalledTimes(1);
    expect(props.setCancelling).toHaveBeenCalledTimes(1);
  });

  it("busy disables every action", () => {
    const { props } = setup({ busy: true });
    for (const m of screen.getAllByRole("button", { name: "More actions" })) fireEvent.click(m);
    const all = screen.getAllByRole("button", { name: /Payment received|Decline/ });
    expect(all.length).toBeGreaterThanOrEqual(4);
    for (const b of all) {
      expect((b as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(b);
    }
    expect(props.setConfirming).not.toHaveBeenCalled();
    expect(props.setCancelling).not.toHaveBeenCalled();
  });

  it("superseded offers stay hidden until asked for, and are never actionable", () => {
    const hidden = setup({ superseded: [OLD_OFFER] });
    expect(screen.queryByText("Carol Ng")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show superseded (1)" }));
    expect(hidden.list.toggleSuperseded).toHaveBeenCalledOnce();
    hidden.unmount();

    setup({ superseded: [OLD_OFFER], showSuperseded: true });
    const carol = row("Carol Ng");
    expect(carol.getByText("Superseded")).toBeTruthy();
    expect(carol.getByText("PKG-2026-0003")).toBeTruthy();
    expect(carol.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Hide superseded (1)" })).toBeTruthy();
  });

  it("a panel of only superseded offers still renders (count 0)", () => {
    setup({ pending: [], superseded: [OLD_OFFER] });
    expect(screen.getByText("Waiting for you to confirm payment (0)")).toBeTruthy();
  });
});

it("offers search and filters once more than five are waiting, or while they are in use", () => {
  const few = setup();
  expect(screen.queryByRole("button", { name: "Filters" })).toBeNull();
  few.unmount();
  setup({ pending: Array.from({ length: 6 }, (_, i) => purchase({ id: `w${i}`, parent_name: `Family ${i}` })) });
  fireEvent.click(screen.getByRole("button", { name: "Filters" }));
  expect(screen.getAllByRole("option")).toHaveLength(6);
});

it("pages past the first 50 purchases", () => {
  const { list } = setup({ total: 51 });
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(list.setOffset).toHaveBeenCalledWith(50);
});

it("keeps failed requests unavailable until retry", () => {
  const { list } = setup({ error: "offline" });
  expect(screen.queryByText("Payment received")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(list.reload).toHaveBeenCalledOnce();
});

it("sends parent sorting to the server and preserves response order", () => {
  const { list } = setup({ pending: [BOB, ALICE] });
  fireEvent.click(screen.getByRole("button", { name: "Parent" }));
  expect(list.sort.toggle).toHaveBeenCalledWith("parent_name", "asc");
  expect(within(screen.getAllByRole("row")[1]).getByText("Bob Lim")).toBeTruthy();
});

it("does not flash a confirmation panel before the initial page arrives", () => {
  const { container } = setup({ loading: true, pending: [] });
  expect(container.innerHTML).toBe("");
});

it("removes confirmation and open write actions on permission loss without hiding details", () => {
  const item = purchase({ student_id: "child", student_name: "Student" });
  const { props, rerender } = setup({ pending: [item], superseded: [OLD_OFFER], openChangeChild: vi.fn() });
  const writes = /Payment received|Not received|More actions|Change child|Decline/;
  fireEvent.click(screen.getByRole("button", { name: "More actions" }));
  expect(screen.getAllByRole("button", { name: writes })).toHaveLength(4);
  rerender(<PendingPanel {...props} canEdit={false} />);
  expect(screen.queryAllByRole("button", { name: writes })).toHaveLength(0);
  expect(screen.getByRole("button", { name: "Show superseded (1)" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Details: " + item.parent_name }));
  expect(screen.getByText("For this child only, not shared with siblings")).toBeTruthy();
});

it("keeps superseded context but drops write guidance and the action column in View", () => {
  const { props, rerender } = setup({ pending: [ALICE], superseded: [OLD_OFFER], showSuperseded: true });
  fireEvent.click(screen.getByRole("button", { name: "About confirming a payment" }));
  expect(screen.getByText(/Confirm once the parent/)).toBeTruthy();
  expect(screen.getAllByRole("columnheader")).toHaveLength(7);
  for (const tr of bodyRows()) expect(within(tr).getAllByRole("cell")).toHaveLength(7);
  rerender(<PendingPanel {...props} canEdit={false} />);
  expect(screen.queryByRole("button", { name: "About confirming a payment" })).toBeNull();
  expect(screen.getAllByRole("columnheader")).toHaveLength(6);
  for (const tr of bodyRows()) expect(within(tr).getAllByRole("cell")).toHaveLength(6);
  expect(screen.getByText(/a newer request replaced it/)).toBeTruthy();
});

it("offers Not received only where the parent says they paid, and shows the date afterwards", () => {
  const lost = purchase({ id: "p9", parent_name: "Dee Ong", not_received_at: "2026-12-23T02:00:00Z" });
  const { props } = setup({ pending: [BOB, lost] });
  fireEvent.click(row("Bob Lim").getByRole("button", { name: "Not received" }));
  expect(props.openNotReceived).toHaveBeenCalledWith(BOB);
  expect(row("Dee Ong").queryByRole("button", { name: "Not received" })).toBeNull();
  expect(row("Dee Ong").getByText("Not received, 23 Dec")).toBeTruthy();
});
