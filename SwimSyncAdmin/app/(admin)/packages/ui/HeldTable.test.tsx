import { beforeEach, describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { HeldTable } from "./HeldTable";
import type { PurchaseRecord as Purchase } from "../types";


const table = vi.hoisted(() => vi.fn());
const history = vi.hoisted(() => ({ lines: {} as Record<string, string[]> }));
vi.mock("../domain/usePurchaseTable", () => ({ usePurchaseTable: table }));
const low = vi.hoisted(() => ({ ids: new Set<string>(), failed: false }));
vi.mock("../domain/useLowPackages", () => ({
  useLowPackages: () => ({ failed: low.failed, low: (p: Purchase) => low.ids.has(p.id) }),
}));
vi.mock("../domain/useExtensionHistory", () => ({ useExtensionHistory: () => (p: Purchase) => history.lines[p.id] ?? [] }));

function purchase(over: Partial<Purchase>): Purchase {
  return {
    id: "p1",
    parent_id: "par1",
    parent_name: "Alice Tan",
    name: "10-lesson pack",
    category_name: "Tadpoles",
    lesson_count: 10,
    rate_per_lesson: 30,
    total_value: 300,
    amount_payable: 300,
    discount_amount: 0,
    value_remaining: 180,
    lessons_remaining: 6,
    status: "active",
    confirmed_at: null,
    product_id: "prod1",
    requested_at: "2026-08-01T02:00:00Z",
    start_date: "2026-08-02",
    expires_on: "2099-12-31",
    no_expiry: false,
    holiday_extension_days: 0,
    cancel_extension_days: 0,
    manual_extension_days: 0,
    reference_number: "PKG-2026-0001",
    offered_by: null,
    paid_claimed_at: null,
    not_received_at: null,
    superseded_by: null,
    refund: null,
    children: ["Mia", "Max"],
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
  parent_name: "Bob Lim",
  reference_number: "PKG-2026-0002",
  status: "exhausted",
  value_remaining: 0,
  lessons_remaining: 0,
  children: [],
  category_name: null,
});
const CAROL = purchase({
  id: "p3",
  parent_name: "Carol Ng",
  reference_number: "PKG-2026-0003",
  expires_on: "2020-01-31",
  value_remaining: 90,
  lessons_remaining: 3,
  children: [],
  holiday_extension_days: 1,
  cancel_extension_days: 2,
});

type Props = ComponentProps<typeof HeldTable>;
function setup({ held = [ALICE, BOB, CAROL], heldMatches = held, heldSearch = "", loading = false,
  total = heldMatches.length, error = null, ...over }: Partial<Props> & {
  held?: Purchase[]; heldMatches?: Purchase[]; heldSearch?: string; loading?: boolean; total?: number; error?: string | null;
} = {}) {
  const sort = { key: "parent_name", dir: "asc", toggle: vi.fn() };
  const list = {
    query: { search: heldSearch, searchField: "all", filters: {}, offset: 0, limit: 50, sort },
    page: loading || error ? undefined : { rows: heldMatches, total, scopeTotal: Math.max(total, held.length),
      summary: { pending: 0, superseded: 0 } },
    total, error, loading, pending: loading, sort, reload: vi.fn(), setOffset: vi.fn(), change: vi.fn(),
    clearAll: vi.fn(), setFilters: vi.fn(), loadChoices: vi.fn(async () => []),
  };
  table.mockReturnValue(list);
  const props: Props = {
    refreshVersion: 0,
    busy: false,
    openExtend: vi.fn(),
    setCancelling: vi.fn(),
    setSaleModal: vi.fn(),
    canEdit: true,
    openRefund: vi.fn(),
    openReverse: vi.fn(),
    checkBacklog: vi.fn(),
    checking: null,
    ...over,
  };
  const utils = render(<HeldTable {...props} />);
  return { props, list, ...utils };
}

const detailButton = (name: string) => screen.getByRole("button", { name: "Details: " + name });
const row = (name: string) => within(detailButton(name).closest("tr")!);
const details = (name: string) => {
  const button = detailButton(name);
  fireEvent.click(button);
  return within(button.closest("tr")!.querySelector<HTMLElement>("[data-cell-details]")!);
};
const menu = (name: string) => {
  fireEvent.click(row(name).getByRole("button", { name: "More actions" }));
  return row(name);
};

beforeEach(() => {
  history.lines = {};
  low.ids = new Set();
  low.failed = false;
});

describe("HeldTable", () => {
  it("manual extensions are listed in that package's details, and a failure leaves the table working", () => {
    history.lines = {
      p1: ["22/12/2026 · +14 days · Goodwill"],
      p3: ["Could not load the manual extension history."],
    };
    setup();
    expect(details("Alice Tan").getByText("22/12/2026 · +14 days · Goodwill")).toBeTruthy();
    expect(details("Carol Ng").getByText("Could not load the manual extension history.")).toBeTruthy();
    expect(row("Bob Lim").getByText("Exhausted")).toBeTruthy();
  });

  it("Extend waits for a lesson check that is still loading, so its question cannot come second", () => {
    setup({ checking: "p1" });
    const extend = row("Carol Ng").getByRole("button", { name: "Extend" }) as HTMLButtonElement;
    expect(extend.disabled).toBe(true);
  });

  it("a package with no end date says so, offers no Extend and hides day counts that no longer apply", () => {
    history.lines = { p1: ["22/12/2026 · +14 days · Goodwill"] };
    setup({ held: [purchase({ expires_on: null, no_expiry: true, holiday_extension_days: 7, manual_extension_days: 14 })] });
    expect(row("Alice Tan").getByText("No end date")).toBeTruthy();
    expect(row("Alice Tan").queryByRole("button", { name: "Extend" })).toBeNull();
    expect(details("Alice Tan").queryByText(/days/)).toBeNull();
    expect(menu("Alice Tan").getByText("Check marked lessons")).toBeTruthy();
  });

  it("rows show parent, children, package, reference and status", () => {
    setup();
    const alice = row("Alice Tan");
    expect(alice.getByText("Mia")).toBeTruthy();
    expect(alice.getByText("Max")).toBeTruthy();
    expect(alice.getByText("PKG-2026-0001")).toBeTruthy();
    expect(alice.getByText("Active")).toBeTruthy();
    expect(alice.getByText("10-lesson pack")).toBeTruthy();
    const bob = row("Bob Lim");
    expect(bob.getByText("PKG-2026-0002")).toBeTruthy();
    expect(bob.getByText("Exhausted")).toBeTruthy();
    expect(details("Alice Tan").getByText("10-lesson pack · Tadpoles")).toBeTruthy();
    expect(details("Bob Lim").getByText("10-lesson pack · all classes")).toBeTruthy();
  });

  it("an active package shows lessons left and its stored balance — one figure, no *", () => {
    setup();
    const alice = row("Alice Tan").getByTestId("live-remaining");
    expect(alice.textContent).toBe("6 · S$180.00");
    expect(alice.title).toBe("6 of 10 lessons left");
    expect(alice.querySelector<HTMLElement>("[style]")!.style.width).toBe("60%");
    expect(row("Carol Ng").getByTestId("live-remaining").textContent).toBe("3 · S$90.00");
    expect(screen.queryByText("*")).toBeNull();
    expect(screen.queryByText(/Remaining balances are live/)).toBeNull();

    expect(row("Bob Lim").queryByTestId("live-remaining")).toBeNull();
    expect(row("Bob Lim").getByText("S$0.00")).toBeTruthy();
  });

  it("an active package past its expiry says expired; a future one does not", () => {
    setup();
    expect(row("Carol Ng").getByText("Expired")).toBeTruthy();
    expect(row("Carol Ng").getByTitle(/still lists it under Active/)).toBeTruthy();
    expect(row("Alice Tan").queryByText("Expired")).toBeNull();
    expect(row("Carol Ng").queryByText(/public holidays/)).toBeNull();
    const carol = details("Carol Ng");
    expect(carol.getByText("+1 day · public holidays")).toBeTruthy();
    expect(carol.getByText("+2 days · cancelled lessons")).toBeTruthy();
  });

  it("keeps the complete reference and balance in the details panel", () => {
    setup({ held: [purchase({ reference_number: "PKG-2026-123456789012", value_remaining: 123456.78 })] });
    const panel = details("Alice Tan");
    expect(panel.getByText("PKG-2026-123456789012")).toBeTruthy();
    expect(panel.getByText(/S\$123456\.78/)).toBeTruthy();
  });

  it("a child whose name holds a comma is one student", () => {
    setup({ held: [purchase({ children: ["Tan, Amelia"] })] });
    expect(row("Alice Tan").getByText("Tan, Amelia")).toBeTruthy();
  });

  it("a one-child package names only that child, and its details say it is not shared", () => {
    setup({ held: [purchase({ student_id: "s1", student_name: "Mia" })] });
    expect(row("Alice Tan").getByText("Mia")).toBeTruthy();
    expect(row("Alice Tan").queryByText("Max")).toBeNull();
    expect(details("Alice Tan").getByText("For this child only, not shared with siblings")).toBeTruthy();
  });

  it("Extend/Cancel only on an active package, and they act on that row", () => {
    const { props } = setup();
    expect(row("Bob Lim").getAllByRole("button")).toEqual([detailButton("Bob Lim")]);
    fireEvent.click(row("Carol Ng").getByRole("button", { name: "Extend" }));
    expect(props.openExtend).toHaveBeenCalledWith(CAROL);
    expect(row("Alice Tan").queryByRole("button", { name: "Cancel" })).toBeNull();
    fireEvent.click(menu("Alice Tan").getByRole("button", { name: "Cancel" }));
    expect(props.setCancelling).toHaveBeenCalledWith(ALICE);
    expect(props.openExtend).toHaveBeenCalledTimes(1);
    expect(props.setCancelling).toHaveBeenCalledTimes(1);
  });

  it("Check marked lessons: active rows only, packages:edit only, acts on that row", () => {
    const { props, unmount } = setup();
    const CHECK = { name: "Check marked lessons" };
    expect(row("Bob Lim").queryByRole("button", CHECK)).toBeNull();
    fireEvent.click(menu("Carol Ng").getByRole("button", CHECK));
    expect(props.checkBacklog).toHaveBeenCalledWith(CAROL);
    expect(props.checkBacklog).toHaveBeenCalledTimes(1);
    unmount();

    setup({ canEdit: false });
    expect(row("Carol Ng").queryByRole("button", { name: "More actions" })).toBeNull();
  });

  it("a check in flight says so on its row and locks every row's Check", () => {
    const { props } = setup({ checking: ALICE.id });
    expect(menu("Alice Tan").getByRole("button", { name: "Checking…" })).toBeTruthy();
    const carol = menu("Carol Ng").getByRole("button", { name: "Check marked lessons" });
    expect((carol as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(carol);
    expect(props.checkBacklog).not.toHaveBeenCalled();
  });

  it("busy locks Extend and Cancel", () => {
    const { props } = setup({ busy: true });
    menu("Alice Tan");
    menu("Carol Ng");
    const locked = screen.getAllByRole("button", { name: /^(Extend|Cancel)$/ });
    expect(locked).toHaveLength(4);
    for (const b of locked) {
      expect((b as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(b);
    }
    expect(props.openExtend).not.toHaveBeenCalled();
    expect(props.setCancelling).not.toHaveBeenCalled();
  });

  it("Record a sale opens the sale modal; search reports what was typed", () => {
    const { props, list } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Record a sale" }));
    expect(props.setSaleModal).toHaveBeenCalledWith(true);
    fireEvent.change(screen.getByPlaceholderText("Search parent, package or ref"), {
      target: { value: "PKG-2026-0002" },
    });
    expect(list.change).toHaveBeenCalledWith({ search: "PKG-2026-0002" });
  });

  it("the three empty states are distinct", () => {
    const loading = setup({ loading: true, held: [] });
    expect(screen.getByText("Loading…")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByPlaceholderText("Search parent, package or ref")).toBeTruthy();
    loading.unmount();

    const none = setup({ held: [] });
    expect(screen.getByText("Nobody holds a package yet.")).toBeTruthy();
    expect(none.container.querySelector("svg[viewBox='0 0 180 120']")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Filters" })).toBeNull();
    expect(screen.getByRole("button", { name: "Record a sale" })).toBeTruthy();
    none.unmount();

    setup({ heldMatches: [], heldSearch: "zzz" });
    expect(screen.getByText("No held package matches “zzz”.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

});

describe("HeldTable refunds", () => {
  const CANCELLED = purchase({
    id: "p9",
    parent_name: "Dan Koh",
    reference_number: "PKG-2026-0009",
    status: "cancelled",
    confirmed_at: "2026-09-16T05:46:00Z",
    amount_payable: 350,
    lessons_remaining: 0,
  });
  const REFUND = { id: "r1", parent_package_id: "p9", amount: 120, refunded_on: "2026-09-20", note: "moved" };

  it("a cancelled, paid package offers Record refund, acting on that row; active rows do not", () => {
    const { props } = setup({ held: [ALICE, CANCELLED] });
    expect(row("Alice Tan").queryByText("Record refund")).toBeNull();
    fireEvent.click(row("Dan Koh").getByText("Record refund"));
    expect(props.openRefund).toHaveBeenCalledWith(CANCELLED);
  });

  it("a recorded refund shows its amount and SGT date, with Reverse refund in the menu", () => {
    const { props } = setup({ held: [{ ...CANCELLED, refund: REFUND }] });
    const dan = row("Dan Koh");
    expect(details("Dan Koh").getByText(/^Refunded S\$120\.00 on 20\/09\/2026 — moved$/)).toBeTruthy();
    expect(dan.queryByText("Record refund")).toBeNull();
    expect(dan.queryByRole("button", { name: "Reverse refund" })).toBeNull();
    fireEvent.click(menu("Dan Koh").getByRole("button", { name: "Reverse refund" }));
    expect(props.openReverse).toHaveBeenCalledWith({ ...CANCELLED, refund: REFUND }, REFUND);
  });

  it("a view-only admin sees the refund but no Record or Reverse", () => {
    setup({ held: [{ ...CANCELLED, refund: REFUND }], canEdit: false });
    expect(details("Dan Koh").getByText(/^Refunded S\$120\.00/)).toBeTruthy();
    expect(screen.queryByText(/Reverse/)).toBeNull();
    expect(row("Dan Koh").queryByRole("button", { name: "More actions" })).toBeNull();
    setup({ held: [purchase({ ...CANCELLED, id: "p10", parent_name: "Eve Ong" })], canEdit: false });
    expect(row("Eve Ong").queryByText("Record refund")).toBeNull();
  });

  it("a failed refunds read hides every refund control and says so", () => {
    const { list } = setup({ held: [CANCELLED], error: "offline" });
    expect(screen.queryByText("Record refund")).toBeNull();
    expect(screen.queryByText("Dan Koh")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(list.reload).toHaveBeenCalledOnce();
  });
});

it("tags only the packages that are running low, and says when that can't be checked", () => {
  low.ids = new Set(["p1"]);
  const view = setup();
  expect(row("Alice Tan").getByText("Low")).toBeTruthy();
  expect(row("Bob Lim").queryByText("Low")).toBeNull();
  view.unmount();
  low.failed = true;
  setup();
  expect(screen.getByRole("alert").textContent).toMatch(/Could not check which packages are running low/);
});

it("offers server filters", () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: "Filters" }));
  expect(screen.getAllByRole("option")).toHaveLength(8);
});

it("pages past the first 50 purchases", () => {
  const { list } = setup({ total: 51 });
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(list.setOffset).toHaveBeenCalledWith(50);
});

it("sends parent sorting to the server and preserves response order", () => {
  const { list } = setup({ held: [BOB, ALICE] });
  fireEvent.click(screen.getByRole("button", { name: "Parent" }));
  expect(list.sort.toggle).toHaveBeenCalledWith("parent_name", "asc");
  expect(within(screen.getAllByRole("row")[1]).getByText("Bob Lim")).toBeTruthy();
});

it("does not open a sale when the picker data is unavailable", () => {
  const { props } = setup({ saleDisabled: true });
  const button = screen.getByRole("button", { name: "Record a sale" });
  expect((button as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(button);
  expect(props.setSaleModal).not.toHaveBeenCalled();
});

it("removes sale, renewal and open row actions on permission loss while retaining held details and filters", () => {
  const item = purchase({ student_id: "child", student_name: "Student" });
  const { props, rerender } = setup({
    held: [item], openChangeChild: vi.fn(), action: <button>Generate renewal offers</button>,
  });
  const writes = /Generate renewal offers|Record a sale|Extend|More actions|Check marked lessons|Change child|Cancel/;
  fireEvent.click(screen.getByRole("button", { name: "More actions" }));
  expect(screen.getAllByRole("button", { name: writes })).toHaveLength(7);
  rerender(<HeldTable {...props} canEdit={false} />);
  expect(screen.queryAllByRole("button", { name: writes })).toHaveLength(0);
  expect(screen.getByRole("button", { name: "Filters" })).toBeTruthy();
  expect(details(item.parent_name).getByText("For this child only, not shared with siblings")).toBeTruthy();
});

it("drops the reserved action width and column in View while preserving Edit geometry", () => {
  const { props, rerender } = setup({ held: [ALICE] });
  const wrapper = screen.getByRole("table").parentElement!;
  expect(wrapper.className).toContain("!w-[116px]");
  expect(screen.getAllByRole("columnheader")).toHaveLength(9);
  expect(screen.getAllByRole("cell")).toHaveLength(9);
  rerender(<HeldTable {...props} canEdit={false} />);
  expect(wrapper.className).not.toContain("!w-[116px]");
  expect(screen.getAllByRole("columnheader")).toHaveLength(8);
  expect(screen.getAllByRole("cell")).toHaveLength(8);
  expect(screen.getAllByRole("columnheader")[7].textContent).toBe("Status");
});
