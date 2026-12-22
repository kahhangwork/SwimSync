import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { InvoicePage, InvoiceQuery, InvoiceRow } from "./types";

const { h, through } = vi.hoisted(() => {
  type Mocks = Record<string, ReturnType<typeof vi.fn<(...args: any[]) => any>>>;
  const h = { address: "", repo: {} as Mocks, rpc: {} as Mocks, api: {} as Mocks, fetchInvoicePage: vi.fn() };
  const through = (of: "repo" | "rpc" | "api", names: string[]) =>
    Object.fromEntries(names.map((name) => [name, (...args: unknown[]) => h[of][name](...args)]));
  return { h, through };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/invoices",
  useSearchParams: () => new URLSearchParams(h.address),
}));
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ userId: "u1", tenantId: "tenant-A", perms: { levels: { billing: "edit" } } }),
}));
vi.mock("./dao/invoices.repo", () => through("repo", [
  "getUser", "getSession", "fetchProfile", "fetchTenant", "fetchPendingDebits", "fetchBillingPeriods", "fetchBillingRuns",
  "fetchInvoiceMonths", "fetchMayNotHaveArrived", "fetchCoverageClasses", "fetchClaimedStudentIds", "fetchLiveSettlements",
]));
vi.mock("./dao/invoices.rpc", () => through("rpc", ["unbilledSealedLessons", "packageMonthFunding", "confirmInvoicePaid"]));
vi.mock("./dao/invoices.api", () => through("api", ["generateInvoices", "resendInvoiceEmail"]));
vi.mock("./dao/invoicePage.rpc", () => ({
  fetchInvoicePage: (query: InvoiceQuery) => h.fetchInvoicePage(query),
  fetchInvoiceChoices: vi.fn(),
}));
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: InvoicesPage test reached the real supabase client");
});

import InvoicesPage from "./page";

const ok = (data: unknown) => async () => ({ data, error: null });
const child = { student_id: "s1", student_name: "Mia Koh", lessons: 2, earliest_session_date: "2026-10-03", latest_session_date: "2026-10-10" };
const run = (over: object) => ({
  id: "r1", billing_month: "2026-11", ran_at: "2026-12-07T02:00:00Z", mode: "manual", status: "incomplete_attendance", sealed: false,
  invoices_created: 0, unclaimed_billable: 0, earlier_unbilled_month: null, blocking: null, unclaimed_students: null,
  message: null, error: null, profiles: { full_name: "Owner" }, ...over,
});
const invoice = (n: number, over: Partial<InvoiceRow> = {}): InvoiceRow => ({
  id: `inv-${n}`, billing_month: "2026-10", gross_amount: 120, package_applied: 0, credit_applied: 0, balance_adjustment: 0,
  net_amount: 120, status: "outstanding", parent_name: `Parent ${n}`, student_names: `Child ${n}`, reference_number: `INV-${n}`,
  public_token: `tok-${n}`, reminded_at: null, paid_claimed_at: null, due_date: "2026-11-21", is_overdue: false,
  due_date_changes: [], wa_number: "6591234567", raw_phone: "91234567", student_name_list: [`Child ${n}`], ...over,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T10:00:00+08:00") });
  h.address = "";
  h.repo = {
    getUser: vi.fn(async () => ({ data: { user: { id: "u1" } } })),
    getSession: vi.fn(async () => ({ data: { session: { access_token: "token" } } })),
    fetchProfile: vi.fn(ok({ role: "coach", tenant_id: "tenant-A" })),
    fetchTenant: vi.fn(ok({ display_name: "Splash", invoice_run_day: 7 })),
    fetchPendingDebits: vi.fn(ok([])),
    fetchBillingPeriods: vi.fn(ok([])),
    fetchBillingRuns: vi.fn(ok([])),
    fetchInvoiceMonths: vi.fn(ok([])),
    fetchMayNotHaveArrived: vi.fn(ok([])),
    fetchCoverageClasses: vi.fn(ok([])),
    fetchClaimedStudentIds: vi.fn(ok([])),
    fetchLiveSettlements: vi.fn(ok([])),
  };
  h.rpc = {
    unbilledSealedLessons: vi.fn(ok([])),
    packageMonthFunding: vi.fn(ok([])),
    confirmInvoicePaid: vi.fn(ok(null)),
  };
  h.api = { generateInvoices: vi.fn(async () => ({ ok: true, json: { invoices_created: 3, sealed: true } })), resendInvoiceEmail: vi.fn() };
  h.fetchInvoicePage = vi.fn(async (query: InvoiceQuery): Promise<InvoicePage> => ({
    rows: [], total: 0, scopeTotal: 0, offset: query.offset, revision: "1",
    summary: { total: { amount: 0, invoices: 0 }, overdue: { amount: 0, invoices: 0 }, claimed: { amount: 0, invoices: 0 } },
  }));
});

afterEach(() => vi.useRealTimers());

const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
async function open() {
  const view = render(<InvoicesPage />);
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return view;
}
async function press(target: HTMLElement) {
  fireEvent.click(target);
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const monthInput = () => document.querySelector('input[type="month"]') as HTMLInputElement;

describe("InvoicesPage — pending debits are read for the page's own tenant", () => {
  const generate = async () => {
    await press(button("Generate Invoices"));
    await press(button("Yes, generate"));
  };

  it("loads pending debits for the tenant it resolved", async () => {
    await open();
    expect(h.repo.fetchPendingDebits.mock.calls).toEqual([["tenant-A"]]);
  });

  it("reloads them for the same tenant after a generation run", async () => {
    await open();
    await generate();
    expect(h.api.generateInvoices.mock.calls).toEqual([["token", "2026-11"]]);
    expect(h.repo.fetchPendingDebits.mock.calls).toEqual([["tenant-A"], ["tenant-A"]]);
  });

  it("loads none when it resolves no tenant", async () => {
    h.repo.fetchProfile.mockImplementation(ok({ role: "platform_admin", tenant_id: null }));
    await open();
    expect(screen.getByText("Platform admin.")).toBeTruthy();
    await generate();
    expect(h.api.generateInvoices).toHaveBeenCalledTimes(1);
    expect(h.repo.fetchPendingDebits).not.toHaveBeenCalled();
  });
});

it("still holds everything an admin needs to bill a month and collect it", async () => {
  h.repo.fetchBillingPeriods.mockImplementation(ok(["2026-09", "2026-08", "2026-07", "2026-06"].map((billing_month) => (
    { billing_month, completed_at: "2026-10-08T02:00:00Z" }))));
  h.repo.fetchBillingRuns.mockImplementation(ok([
    run({ blocking: [{ class_id: "c1", class_title: "Tadpoles", session_date: "2026-11-14", unmarked_student_count: 2 }] }),
    run({ id: "r2", billing_month: "2026-10", ran_at: "2026-11-07T02:00:00Z", status: "ok", invoices_created: 4, unclaimed_billable: 2, unclaimed_students: [child] }),
  ]));
  h.repo.fetchMayNotHaveArrived.mockImplementation(ok([{
    id: "inv-9", billing_month: "2026-10", reference_number: "INV-0009", invoice_email_claimed_at: "2026-11-07T02:00:00Z",
    parents: { profiles: { full_name: "Priya Nair" } },
  }]));
  h.repo.fetchPendingDebits.mockImplementation(ok([{
    parent_id: "p1", tenant_id: "tenant-A", debit_balance: 30, parents: { profiles: { full_name: "Rachel Ong" } },
  }]));
  h.rpc.unbilledSealedLessons.mockImplementation(ok([{ ...child, student_name: "Noah Lim", billing_month: "2026-09" }]));
  const claimed = invoice(1, { paid_claimed_at: "2026-12-01T02:00:00Z" });
  const rows = [claimed, ...Array.from({ length: 50 }, (_, i) => invoice(i + 2))];
  h.fetchInvoicePage.mockImplementation(async ({ offset, limit }: InvoiceQuery) => ({
    rows: rows.slice(offset, offset + limit), total: 51, scopeTotal: 51, offset, revision: "1",
    summary: { total: { amount: 6120, invoices: 51 }, overdue: { amount: 640, invoices: 3 }, claimed: { amount: 120, invoices: 1 } },
  }));
  await open();

  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Monthly invoices");
  expect(screen.getByRole("link", { name: "Credit notes" }).getAttribute("href")).toBe("/credit-notes");

  const cards = screen.getByTestId("outstanding-cards").textContent;
  for (const text of ["Total outstandingS$6,120.00", "OverdueS$640.00", "Claimed, to checkS$120.00"]) expect(cards).toContain(text);

  expect(screen.getByTestId("pending-debits").textContent).toContain("Rachel Ongowes S$30.00");
  expect(screen.getByTestId("orphan-report").textContent).toContain("Noah Lim");

  const close = within(screen.getByTestId("close-month"));
  const months = within(close.getByTestId("billing-months"));
  const october = within(months.getByTestId("billing-month-2026-10"));
  expect(months.getByTestId("billing-month-2026-11").getAttribute("data-state")).toBe("open");

  expect(close.getByTestId("generate-blocked-reason").textContent).toContain("Last run for Nov 2026 refused · 1 lesson unmarked");
  await press(close.getByRole("button", { name: "→ Review" }));
  expect(screen.getByRole("heading", { name: "Cannot generate invoices" })).toBeTruthy();
  expect(screen.getByText("Tadpoles")).toBeTruthy();
  await press(button("Close"));

  await press(october.getByRole("button", { name: "Unclaimed (1)" }));
  expect(screen.getByRole("heading", { name: "Some lessons have no parent account to bill" })).toBeTruthy();
  expect(screen.getByText("Mia Koh")).toBeTruthy();
  expect(monthInput().value).toBe("2026-10");
  await press(button("Close"));

  await press(october.getByRole("button", { name: "1 invoice email may not have arrived" }));
  expect(within(screen.getByTestId("undelivered-2026-10")).getByRole("button", { name: "Resend" })).toBeTruthy();

  await press(october.getByRole("button", { name: "1 run" }));
  expect(october.getByText(/4 created/)).toBeTruthy();

  expect(months.queryByTestId("billing-month-2026-06")).toBeNull();
  await press(months.getByRole("button", { name: "Show all 6 months" }));
  expect(months.getByTestId("billing-month-2026-06")).toBeTruthy();

  await press(close.getByRole("button", { name: "Generate Invoices" }));
  expect(screen.getByRole("heading", { name: "Generate invoices for Oct 2026?" })).toBeTruthy();
  expect(h.repo.fetchCoverageClasses).toHaveBeenCalledWith("tenant-A");
  expect(h.api.generateInvoices).not.toHaveBeenCalled();
  await press(button("Cancel"));

  expect(screen.getByPlaceholderText("Search parent name…")).toBeTruthy();
  for (const name of ["All", "Outstanding", "Claimed", "Paid", "Filters"]) expect(button(name).disabled).toBe(false);
  expect(button("Export CSV").disabled).toBe(false);

  expect(screen.getByRole("navigation", { name: "Table pages" }).textContent).toContain("1–50 of 51");
  await press(button("Next"));
  expect(screen.getByText("51–51 of 51")).toBeTruthy();
  await press(button("Previous"));

  const rowOf = (parent: string) => within(screen.getByRole("cell", { name: parent }).closest("tr")!);
  await press(rowOf("Parent 2").getByRole("button", { name: "More actions" }));
  for (const name of ["WhatsApp", "Copy link", "Change due date"]) expect(button(name)).toBeTruthy();
  await press(button("Change due date"));
  expect(screen.getByLabelText("New due date")).toBeTruthy();
  await press(button("Cancel"));

  await press(button("WhatsApp reminders"));
  expect(screen.getByRole("heading", { name: "WhatsApp reminders — unpaid invoices" })).toBeTruthy();
  await press(button("Done"));

  await press(rowOf("Parent 2").getByRole("button", { name: "Mark Paid" }));
  expect(rowOf("Parent 1").getByText("Claimed")).toBeTruthy();
  await press(rowOf("Parent 1").getByRole("button", { name: "Mark Paid" }));
  expect(h.rpc.confirmInvoicePaid.mock.calls).toEqual([["inv-2"], ["inv-1"]]);

  h.fetchInvoicePage.mockRejectedValueOnce(new Error("offline"));
  await press(button("Paid"));
  expect(screen.getByText(/Could not load the invoices: offline/)).toBeTruthy();
  await press(button("Refresh invoices"));
  expect(screen.queryByText(/Could not load the invoices/)).toBeNull();
}, 20_000);

it.each([
  ["just after midnight on 1 Jan 2027 in Singapore", "2027-01-01T00:01:00+08:00", "2026-12"],
  ["just before it", "2026-12-31T23:59:00+08:00", "2026-11"],
])("offers the last finished month, %s", async (_when, now, month) => {
  vi.setSystemTime(new Date(now));
  await open();
  expect([monthInput().value, monthInput().max]).toEqual([month, month]);
});

describe("opening already filtered from the address", () => {
  const asked = () => h.fetchInvoicePage.mock.lastCall![0].filters;
  const unpaid = ["Outstanding", "Overdue", "Claimed"];

  it.each([
    ["status=Overdue", { status: ["Overdue"] }],
    ["status=overdue", { status: ["Overdue"] }],
    ["status=CLAIMED", { status: ["Claimed"] }],
    ["status=Outstanding", { status: unpaid }],
    ["status=Paid", { status: ["Paid"] }],
    ["status=All", {}],
    ["status=nonsense", {}],
    ["status=", {}],
    ["", {}],
  ])("%s", async (address, filters) => {
    h.address = address;
    await open();
    expect(asked()).toEqual(filters);
  });

  it("is only a start: a later press wins, and Generate still covers the last finished month", async () => {
    h.address = "status=Overdue&month=2026-01";
    await open();
    await press(button("Paid"));
    expect(asked()).toEqual({ status: ["Paid"] });
    await press(button("All"));
    expect(asked()).toEqual({});
    expect(monthInput().value).toBe("2026-11");
    await press(button("Generate Invoices"));
    await press(button("Yes, generate"));
    expect(h.api.generateInvoices.mock.calls).toEqual([["token", "2026-11"]]);
    await waitFor(() => expect(asked()).toEqual({}));
  });
});
