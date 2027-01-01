import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { InvoicePage, InvoiceQuery, InvoiceRow } from "./types";

const { h, through } = vi.hoisted(() => {
  type Mocks = Record<string, ReturnType<typeof vi.fn<(...args: any[]) => any>>>;
  const h = { active: false, address: "", repo: {} as Mocks, rpc: {} as Mocks, api: {} as Mocks, lessons: {} as Mocks, levels: {} as Record<string, string>, fetchInvoicePage: vi.fn(), everCharged: vi.fn() };
  const through = (of: "repo" | "rpc" | "api" | "lessons", names: string[]) =>
    Object.fromEntries(names.map((name) => [name, (...args: unknown[]) => h[of][name](...args)]));
  return { h, through };
});

vi.mock("@/components/LessonReview", () => ({ useLessonReview: () => ({ enabled: h.active }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/invoices",
  useSearchParams: () => new URLSearchParams(h.address),
}));
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ userId: "u1", tenantId: "tenant-A", perms: { levels: h.levels } }),
}));
vi.mock("./dao/invoices.repo", () => through("repo", [
  "getUser", "getSession", "fetchProfile", "fetchTenant", "fetchPendingDebits", "fetchBillingPeriods", "fetchBillingRuns",
  "fetchInvoiceMonths", "fetchMayNotHaveArrived", "fetchCoverageClasses", "fetchClaimedStudentIds", "fetchLiveSettlements",
]));
vi.mock("./dao/invoices.rpc", () => through("rpc", ["unbilledSealedLessons", "packageMonthFunding", "confirmInvoicePaid", "markInvoiceNotReceived", "setClassPrice"]));
vi.mock("./dao/monthLessons.repo", () => through("lessons", ["loadCalendarData", "fetchMarkableFloor"]));
vi.mock("./dao/invoices.api", () => through("api", ["generateInvoices", "resendInvoiceEmail"]));
vi.mock("./dao/invoicePage.rpc", () => ({
  fetchInvoicePage: (query: InvoiceQuery) => h.fetchInvoicePage(query),
  fetchInvoiceChoices: vi.fn(),
}));
vi.mock("@/lib/chargeTerms.repo", () => ({ readEverCharged: (tenantId: string) => h.everCharged(tenantId) }));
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
  id: `inv-${n}`, billing_month: "2026-10", gross_amount: 120, package_applied: 0, referral_discount: 0, credit_applied: 0, balance_adjustment: 0,
  net_amount: 120, status: "outstanding", parent_name: `Parent ${n}`, student_names: `Child ${n}`, reference_number: `INV-${n}`,
  public_token: `tok-${n}`, reminded_at: null, paid_claimed_at: null, not_received_at: null, due_date: "2026-11-21", is_overdue: false,
  due_date_changes: [], wa_number: "6591234567", raw_phone: "91234567", student_name_list: [`Child ${n}`], ...over,
});

const mondays = (children: number, marked: number, month = "2026-11") => {
  const dates = Array.from({ length: marked }, (_, i) => `${month}-${String(i * 7 + (month === "2026-11" ? 2 : 7)).padStart(2, "0")}`);
  const sessions = dates.map((session_date) => ({ id: session_date, class_id: "c1", session_date, off_schedule_reason: null, cancelled_at: null, cancellation_reason: null }));
  return { ok: true, data: {
    classes: [{ id: "c1", title: "Tadpoles", day_of_week: "monday", start_time: "09:00:00", end_time: "10:00:00", location_name: "Pool", coach_id: "k",
      colour: "blue", capacity: 4, category_default_capacity: null, is_active: true, deactivated_at: null }],
    sessions,
    enrolments: Array.from({ length: children }, (_, i) => ({ student_id: `s${i}`, class_id: "c1", enrolled_at: "2026-01-01T00:00:00+08:00", unenrolled_at: null, full_name: `Child ${i}` })),
    bookings: [], attendance: sessions.map((s) => ({ lesson_session_id: s.id, student_id: "s0", status: "present" })),
    notices: [], substitutes: [], classRates: [], shadows: [], absences: [], coachNames: new Map(), holidays: [], coachOptions: [],
  } };
};
const closed = (...months: string[]) => ok(months.map((billing_month) => ({ billing_month, completed_at: "2026-12-11T02:00:00Z" })));
const never = () => new Promise<never>(() => {});
const refused = async () => ({ data: null, error: { message: "offline" } });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T10:00:00+08:00") });
  h.active = false;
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
    markInvoiceNotReceived: vi.fn(ok("2026-12-22T02:00:00Z")),
  };
  h.api = { generateInvoices: vi.fn(async () => ({ ok: true, json: { invoices_created: 3, sealed: true } })), resendInvoiceEmail: vi.fn() };
  h.levels = { billing: "edit", operations: "edit" };
  h.everCharged = vi.fn(ok(null));
  h.lessons = { fetchMarkableFloor: vi.fn(async () => null), loadCalendarData: vi.fn(async () => mondays(0, 0)) };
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
const generateButton = () => button(/^(Generate invoices for |Generating…)/);
const closeTitle = () => within(screen.getByTestId("close-month")).getByRole("heading", { level: 2 }).textContent;
const monthInput = () => document.querySelector('input[type="month"]') as HTMLInputElement;

describe("InvoicesPage — pending debits are read for the page's own tenant", () => {
  const generate = async () => {
    await press(generateButton());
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
  h.fetchInvoicePage.mockImplementation(async ({ offset, limit, filters }: InvoiceQuery) => ({
    rows: rows.filter((row) => row !== claimed || !filters.status || filters.status.includes("Claimed")).slice(offset, offset + limit),
    total: filters.status && !filters.status.includes("Claimed") ? 50 : 51, scopeTotal: 51, offset, revision: "1",
    summary: { total: { amount: 6120, invoices: 51 }, overdue: { amount: 640, invoices: 3 }, claimed: { amount: 120, invoices: 1 } },
  }));
  await open();

  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Monthly invoices");
  expect(screen.getByRole("link", { name: "Credit notes" }).getAttribute("href")).toBe("/credit-notes");

  const cards = screen.getByTestId("outstanding-cards").textContent;
  for (const text of ["Total outstanding S$6,120.00", "Overdue S$640.00", "Claimed, to check S$120.00"]) expect(cards).toContain(text);

  expect(screen.getByTestId("pending-debits").textContent).toContain("Rachel Ongowes S$30.00");
  expect(screen.getByTestId("orphan-report").textContent).toContain("Noah Lim");

  const close = within(screen.getByTestId("close-month"));
  const months = within(close.getByTestId("billing-months"));
  const october = within(months.getByTestId("billing-month-2026-10"));
  expect(months.getByTestId("billing-month-2026-11").getAttribute("data-state")).toBe("open");

  expect(close.getByTestId("generate-blocked-reason").textContent).toContain("Last run for Nov 2026 refused · 1 lesson unmarked");
  await press(close.getByRole("button", { name: "Review" }));
  expect(screen.getByRole("heading", { name: "Cannot generate invoices" })).toBeTruthy();
  expect(screen.getByText("Tadpoles")).toBeTruthy();
  await press(button("Close"));

  await press(october.getByRole("button", { name: "Unclaimed (1)" }));
  expect(screen.getByRole("heading", { name: "Some lessons have no parent account to bill" })).toBeTruthy();
  expect(screen.getByText("Mia Koh")).toBeTruthy();
  expect(monthInput().value).toBe("2026-10");
  await press(button("Close"));

  await press(october.getByRole("button", { name: "Review: 1 invoice email may not have arrived, Oct 2026" }));
  expect(within(screen.getByTestId("undelivered-2026-10")).getByRole("button", { name: "Resend" })).toBeTruthy();

  await press(october.getByRole("button", { name: "1 run" }));
  expect(october.getByText(/4 created/)).toBeTruthy();

  expect(months.queryByTestId("billing-month-2026-06")).toBeNull();
  await press(months.getByRole("button", { name: "Past months 3 more, all closed" }));
  expect(months.getByTestId("billing-month-2026-06")).toBeTruthy();

  await press(close.getByRole("button", { name: "Generate invoices for Oct 2026" }));
  expect(screen.getByRole("heading", { name: "Generate invoices for Oct 2026?" })).toBeTruthy();
  expect(h.repo.fetchCoverageClasses).toHaveBeenCalledWith("tenant-A");
  expect(h.api.generateInvoices).not.toHaveBeenCalled();
  await press(button("Cancel"));

  expect(screen.getByPlaceholderText("Search parent name…")).toBeTruthy();
  for (const name of ["All", "Outstanding", "Overdue", "Claimed", "Paid", "Filters"]) expect(button(name).disabled).toBe(false);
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
  const queue = within(screen.getByRole("heading", { name: "WhatsApp reminders — unpaid invoices" }).closest(".max-w-md")!);
  expect(queue.getAllByText(/^Parent \d+/).length).toBe(50);
  expect(queue.queryByText(/^Parent 1( |$)/)).toBeNull();
  await press(button("Done"));

  await press(rowOf("Parent 2").getByRole("button", { name: "Mark paid" }));
  await press(button("Payment received"));
  expect(rowOf("Parent 1").getByText("Claimed")).toBeTruthy();
  await press(rowOf("Parent 1").getByRole("button", { name: "Confirm payment" }));
  await press(button("Payment received"));
  expect(h.rpc.confirmInvoicePaid.mock.calls).toEqual([["inv-2"], ["inv-1"]]);

  h.fetchInvoicePage.mockRejectedValueOnce(new Error("offline"));
  await press(button("Paid"));
  expect(screen.getByText(/Could not load the invoices: offline/)).toBeTruthy();
  await press(button("Refresh invoices"));
  expect(screen.queryByText(/Could not load the invoices/)).toBeNull();
}, 20_000);

describe("a class still priced S$0", () => {
  const unpriced = [{ class_id: "c1", class_title: "Tadpoles", day_of_week: "saturday", start_time: "09:00:00", coach_name: "Ann", first_session_date: "2026-11-07", lessons: 3 }];
  beforeEach(() => {
    h.api.generateInvoices.mockResolvedValueOnce({ ok: true, json: { status: "class_without_price", invoices_created: 0, sealed: false, unpriced } });
    h.rpc.setClassPrice = vi.fn(ok(null));
  });
  const refuse = async () => {
    await open();
    await press(generateButton());
    await press(button("Yes, generate"));
    expect(screen.getByRole("heading", { name: "Cannot generate invoices" })).toBeTruthy();
    expect(screen.getByText("3 lessons at S$0, from Sat, 7 Nov")).toBeTruthy();
    expect(screen.getByText("Sat 9:00 AM, Ann")).toBeTruthy();
  };

  it("says which lessons it left out, and only when there are some", async () => {
    await refuse();
    expect(screen.queryByText(/This check leaves out/)).toBeNull();
    h.api.generateInvoices.mockResolvedValueOnce({ ok: true, json: {
      status: "class_without_price", invoices_created: 0, sealed: false, unpriced,
      unclaimed_students: [{ ...child, student_name: "Kai", lessons: 2, earliest_session_date: "2026-11-07" }, { ...child, student_id: "s9", student_name: null, lessons: 1, earliest_session_date: "2026-11-14" }],
    } });
    await press(button("Close"));
    await press(generateButton());
    await press(button("Yes, generate"));
    expect(screen.getByText(
      "This check leaves out children with no parent account: Kai (2 lessons from Sat, 7 Nov), Unnamed child (1 lesson from Sat, 14 Nov). Check their classes have a price too.",
    )).toBeTruthy();
  });

  it("explains a price it can't take", async () => {
    h.levels = { ...h.levels, pricing: "edit" };
    await refuse();
    const box = screen.getByLabelText("Price per lesson for Tadpoles");
    expect(screen.queryByText(/^Enter a price above/)).toBeNull();
    fireEvent.change(box, { target: { value: "30.555" } });
    expect(button("Set price from Sat, 7 Nov").disabled).toBe(true);
    expect(document.getElementById(box.getAttribute("aria-describedby")!)!.textContent).toBe("Enter a price above S$0, in dollars and cents, such as 30.50.");
  });

  it("takes the price in the popup, then bills on the next press", async () => {
    h.levels = { ...h.levels, pricing: "edit" };
    await refuse();
    expect(button("Set price from Sat, 7 Nov").disabled).toBe(true);
    expect(monthInput().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Price per lesson for Tadpoles"), { target: { value: "30" } });
    await press(button("Set price from Sat, 7 Nov"));
    expect(h.rpc.setClassPrice.mock.calls[0][0]).toEqual({ p_class_id: "c1", p_price: 30, p_from: "2026-11-07", p_expected: 0 });
    expect(screen.queryByRole("heading", { name: "Cannot generate invoices" })).toBeNull();
    expect(screen.getByText("Tadpoles is S$30.00 a lesson from Sat, 7 Nov. Press Generate again.")).toBeTruthy();
    await press(generateButton());
    await press(button("Yes, generate"));
    expect(screen.getByText(/Created 3 invoice\(s\) for Nov 2026/)).toBeTruthy();
  });

  it.each(["none", "view"])("offers no price box to a role with Pricing at %s, and says who to ask", async (pricing) => {
    h.levels = { ...h.levels, pricing };
    await refuse();
    expect(screen.queryByLabelText("Price per lesson for Tadpoles")).toBeNull();
    expect(screen.getByText(/both Billing and Pricing access/)).toBeTruthy();
  });
});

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
    await press(generateButton());
    await press(button("Yes, generate"));
    expect(h.api.generateInvoices.mock.calls).toEqual([["token", "2026-11"]]);
    await waitFor(() => expect(asked()).toEqual({}));
  });
});

describe("Generate is greyed out for two reasons only", () => {
  const blocking = [{ class_id: "c1", class_title: "Tadpoles", session_date: "2026-11-02", unmarked_student_count: 1 }];
  const lastRun = (over: object) => () => { h.repo.fetchBillingRuns.mockImplementation(ok([run(over)])); };

  it.each<[string, () => void]>([
    ["nothing is wrong", () => {}],
    ["lessons are still unmarked", () => { h.lessons.loadCalendarData.mockResolvedValue(mondays(1, 2)); }],
    ["a lesson is partly marked", () => { h.lessons.loadCalendarData.mockResolvedValue(mondays(2, 5)); }],
    ["the lessons are still being counted", () => { h.lessons.loadCalendarData.mockImplementation(never); }],
    ["the lessons could not be counted", () => { h.lessons.loadCalendarData.mockResolvedValue({ ok: false, error: "offline" }); }],
    ["counting the lessons crashed", () => { h.lessons.fetchMarkableFloor.mockRejectedValue(new Error("offline")); }],
    ["the role cannot see lessons", () => { h.levels = { billing: "edit" }; }],
    ["the last run was refused", lastRun({ blocking })],
    ["the last run failed", lastRun({ status: "error", error: "timeout" })],
    ["the last run could not save an invoice", lastRun({ status: "invoice_write_failed" })],
    ["a class was still priced S$0", lastRun({ status: "class_without_price", message: "Tadpoles is still priced S$0." })],
    ["children have no parent to bill", lastRun({ status: "ok", unclaimed_billable: 2, unclaimed_students: [child] })],
    ["an earlier month is unbilled", lastRun({ status: "earlier_month_unbilled", earlier_unbilled_month: "2026-10" })],
    ["there was nothing to bill", lastRun({ status: "nothing_to_bill" })],
    ["the billing months are still loading", () => { h.repo.fetchBillingPeriods.mockImplementation(never); }],
    ["the billing months could not be loaded", () => { h.repo.fetchBillingPeriods.mockImplementation(refused); }],
    ["the school's settings are still loading", () => { h.repo.fetchTenant.mockImplementation(never); }],
    ["the invoices could not be loaded", () => { h.fetchInvoicePage.mockRejectedValue(new Error("offline")); }],
    ["every lesson was paid from packages", () => {
      h.rpc.packageMonthFunding.mockImplementation(ok([{ billing_month: "2026-11", drawn_lessons: 4, waiting_lessons: 0, unmarked_lessons: 0 }]));
    }],
    ["lessons were recorded after billing", () => { h.rpc.unbilledSealedLessons.mockImplementation(ok([{ ...child, billing_month: "2026-10" }])); }],
  ])("a finished month can be billed when %s", async (_why, arrange) => {
    arrange();
    await open();
    expect(closeTitle()).toBe("Close November 2026");
    expect(generateButton().disabled).toBe(false);
    await press(generateButton());
    expect(screen.getByRole("heading", { name: "Generate invoices for Nov 2026?" })).toBeTruthy();
  });

  it.each([
    ["has charged for missed lessons", ok({ id: 1 }), "Generate to close this month and lock its answers."],
    ["never charged", ok(null), "Generate to close it for Accounting (optional)."],
    ["could not be asked", refused, "Generate to close this month and lock its answers."],
    ["could not be reached", async () => { throw new Error("offline"); }, "Generate to close this month and lock its answers."],
  ])("a month paid from packages says what Generate does in a school that %s", async (_why, charged, says) => {
    h.everCharged.mockImplementation(charged);
    h.rpc.packageMonthFunding.mockImplementation(ok([{ billing_month: "2026-11", drawn_lessons: 4, waiting_lessons: 0, unmarked_lessons: 0 }]));
    await open();
    expect(screen.getByTestId("billing-month-2026-11").textContent).toContain(`All package-funded. ${says}`);
    expect(h.everCharged).toHaveBeenCalledWith("tenant-A");
  });

  it("a closed month can be asked for again", async () => {
    h.repo.fetchBillingPeriods.mockImplementation(closed("2026-11"));
    await open();
    await press(button("Bill an earlier month"));
    expect([closeTitle(), generateButton().disabled]).toEqual(["Close November 2026", false]);
  });

  it("a run that failed leaves it ready to press again", async () => {
    h.api.generateInvoices.mockRejectedValue(new Error("offline"));
    await open();
    await press(generateButton());
    await press(button("Yes, generate"));
    expect(screen.getByRole("status").textContent).toContain("Error");
    expect(generateButton().disabled).toBe(false);
  });

  it("wakes up by itself after midnight on a page nobody touches", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"], now: new Date("2026-12-31T23:59:00+08:00") });
    h.repo.fetchBillingPeriods.mockImplementation(closed("2026-11"));
    await open();
    expect(generateButton().disabled).toBe(true);
    await act(async () => { vi.advanceTimersByTime(120_000); });
    expect([closeTitle(), generateButton().disabled]).toEqual(["Close December 2026", false]);
  });

  it("reason 1: the month has not ended, until midnight in Singapore", async () => {
    vi.setSystemTime(new Date("2026-12-31T23:59:00+08:00"));
    h.repo.fetchBillingPeriods.mockImplementation(closed("2026-11"));
    h.lessons.loadCalendarData.mockResolvedValue(mondays(1, 4, "2026-12"));
    await open();
    expect([closeTitle(), generateButton().textContent, generateButton().disabled])
      .toEqual(["Close December 2026", "Generate invoices for Dec 2026", true]);
    expect(screen.getByText("Opens for billing on 1 Jan")).toBeTruthy();
    vi.setSystemTime(new Date("2027-01-01T00:01:00+08:00"));
    await press(button("Paid"));
    expect([closeTitle(), generateButton().disabled]).toEqual(["Close December 2026", false]);
    await press(generateButton());
    await press(button("Yes, generate"));
    expect(h.api.generateInvoices.mock.calls).toEqual([["token", "2026-12"]]);
  });

  it("reason 2: a run is going, and it comes back when the run ends", async () => {
    let finish = (_: unknown) => {};
    h.api.generateInvoices.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    await open();
    await press(generateButton());
    await press(button("Yes, generate"));
    expect([generateButton().textContent, generateButton().disabled]).toEqual(["Generating…", true]);
    await act(async () => { finish({ ok: true, json: { invoices_created: 1, sealed: false } }); await new Promise((r) => setTimeout(r, 0)); });
    expect(generateButton().disabled).toBe(false);
  });
});

it("the card, the button, the confirm box and the request all name the month that was picked", async () => {
  vi.setSystemTime(new Date("2027-01-05T10:00:00+08:00"));
  await open();
  expect(closeTitle()).toBe("Close December 2026");
  fireEvent.change(monthInput(), { target: { value: "2026-11" } });
  await act(async () => {});
  expect([closeTitle(), generateButton().textContent]).toEqual(["Close November 2026", "Generate invoices for Nov 2026"]);
  await press(generateButton());
  expect(screen.getByRole("heading", { name: "Generate invoices for Nov 2026?" })).toBeTruthy();
  await press(button("Yes, generate"));
  expect(h.api.generateInvoices.mock.calls).toEqual([["token", "2026-11"]]);
  await press(button("Back to December 2026"));
  expect([closeTitle(), monthInput().value]).toEqual(["Close December 2026", "2026-12"]);
});

it("a confirm box opened before midnight still bills the month it names", async () => {
  vi.setSystemTime(new Date("2026-12-31T23:59:00+08:00"));
  const { rerender } = await open();
  await press(generateButton());
  vi.setSystemTime(new Date("2027-01-01T00:01:00+08:00"));
  rerender(<InvoicesPage />);
  await act(async () => { window.dispatchEvent(new Event("focus")); await new Promise((r) => setTimeout(r, 0)); });
  expect(screen.getByRole("heading", { name: "Generate invoices for Nov 2026?" })).toBeTruthy();
  await press(button("Yes, generate"));
  expect(h.api.generateInvoices.mock.calls).toEqual([["token", "2026-11"]]);
});

it("the unclaimed list of a run that crossed midnight keeps naming the month that was billed", async () => {
  vi.setSystemTime(new Date("2026-12-31T23:59:00+08:00"));
  h.api.generateInvoices.mockImplementation(async () => {
    vi.setSystemTime(new Date("2027-01-01T00:01:00+08:00"));
    return { ok: true, json: { invoices_created: 1, sealed: false, unclaimed_billable: 2, unclaimed_students: [child] } };
  });
  await open();
  await press(generateButton());
  await press(button("Yes, generate"));
  expect(screen.getByRole("heading", { name: "Some lessons have no parent account to bill" })).toBeTruthy();
  expect(closeTitle()).toBe("Close November 2026");
  await press(button("Close"));
  expect(closeTitle()).toBe("Close December 2026");
});

it("the month cannot be changed while a run is going", async () => {
  let finish = (_: unknown) => {};
  h.api.generateInvoices.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  await open();
  await press(generateButton());
  await press(button("Yes, generate"));
  expect(monthInput().disabled).toBe(true);
  expect(within(screen.getByTestId("close-month")).getAllByRole("button").filter((b) => !b.matches(":disabled")).map((b) => b.getAttribute("aria-label") ?? b.textContent))
    .toEqual([expect.stringContaining("closing a month")]);
  fireEvent.change(monthInput(), { target: { value: "2026-10" } });
  expect(closeTitle()).toBe("Close November 2026");
  await act(async () => { finish({ ok: true, json: { invoices_created: 1, sealed: false, unclaimed_billable: 2, unclaimed_students: [child] } }); await new Promise((r) => setTimeout(r, 0)); });
  await press(button("Close"));
  expect(monthInput().disabled).toBe(false);
});

it("the card keeps naming the month in the confirm box when the closed months arrive late", async () => {
  let arrive = (_: unknown) => {};
  h.repo.fetchBillingPeriods.mockImplementation(() => new Promise((resolve) => { arrive = resolve; }));
  await open();
  await press(generateButton());
  await act(async () => { arrive(await closed("2026-11")()); await new Promise((r) => setTimeout(r, 0)); });
  expect(screen.getByRole("heading", { name: "Generate invoices for Nov 2026?" })).toBeTruthy();
  expect(closeTitle()).toBe("Close November 2026");
  await press(button("Cancel"));
  expect(closeTitle()).toBe("Close December 2026");
});

it("the month cannot be changed behind an open confirm box", async () => {
  await open();
  fireEvent.change(monthInput(), { target: { value: "2026-10" } });
  await press(generateButton());
  expect([monthInput().disabled, (button("Back to November 2026") as HTMLButtonElement).disabled]).toEqual([true, true]);
  await press(button("Yes, generate"));
  expect(h.api.generateInvoices.mock.calls).toEqual([["token", "2026-10"]]);
});

it("the month cannot be changed while the unclaimed children are being looked up", async () => {
  let found = (_: unknown) => {};
  h.repo.fetchBillingRuns.mockImplementation(ok([run({ billing_month: "2026-10", status: "ok", unclaimed_billable: 2, unclaimed_students: [child] })]));
  h.repo.fetchClaimedStudentIds.mockImplementation(() => new Promise((resolve) => { found = resolve; }));
  await open();
  await press(button(/^Unclaimed/));
  fireEvent.change(monthInput(), { target: { value: "2026-11" } });
  expect([closeTitle(), monthInput().disabled]).toEqual(["Close October 2026", true]);
  await act(async () => { found({ data: [], error: null }); await new Promise((r) => setTimeout(r, 0)); });
  expect(screen.getByRole("heading", { name: "Some lessons have no parent account to bill" })).toBeTruthy();
  await press(button("Close"));
  expect(monthInput().disabled).toBe(false);
});

it("the last refusal cannot be opened while a new run is going", async () => {
  h.repo.fetchBillingRuns.mockImplementation(ok([run({ blocking: [{ class_id: "c1", class_title: "Tadpoles", session_date: "2026-11-02", missing: 1 }] })]));
  h.api.generateInvoices.mockImplementation(never);
  await open();
  expect(button("Review").disabled).toBe(false);
  await press(generateButton());
  await press(button("Yes, generate"));
  expect(button("Review").disabled).toBe(true);
});

it("does not call a month open when it could not check", async () => {
  const { unmount } = await open();
  expect(screen.getByText("Open for billing")).toBeTruthy();
  unmount();
  h.repo.fetchBillingPeriods.mockImplementation(refused);
  await open();
  expect(screen.queryByText("Open for billing")).toBeNull();
  expect(screen.getByText("Could not check if this month is closed")).toBeTruthy();
  expect(generateButton().disabled).toBe(false);
});

it("gives no due date when the school's settings could not be read", async () => {
  h.repo.fetchTenant.mockImplementation(ok({ display_name: "Splash", invoice_run_day: 7, invoice_payment_days: 21 }));
  const { unmount } = await open();
  expect(screen.getByText("Due by 12 Jan if you bill today")).toBeTruthy();
  unmount();
  h.repo.fetchTenant.mockImplementation(refused);
  await open();
  expect(screen.queryByText(/^Due by/)).toBeNull();
  expect(screen.getByText("Each invoice shows its due date below.")).toBeTruthy();
});

describe("Mark every lesson", () => {
  const card = () => within(screen.getByTestId("close-month"));

  it("counts that month's lessons and links to the ones left", async () => {
    h.lessons.loadCalendarData.mockResolvedValue(mondays(1, 3));
    await open();
    expect(h.lessons.loadCalendarData.mock.calls).toEqual([[{ from: "2026-11-01", to: "2026-11-30" }]]);
    expect(card().getByText("3 of 5")).toBeTruthy();
    expect(card().getByRole("link", { name: "Mark the last 2" }).getAttribute("href")).toBe("/lessons?mode=needs");
  });

  it("says All marked once none are left, and never for a month with no lessons", async () => {
    h.lessons.loadCalendarData.mockResolvedValue(mondays(1, 5));
    const { unmount } = await open();
    expect(card().getByText("All marked")).toBeTruthy();
    unmount();
    h.lessons.loadCalendarData.mockResolvedValue(mondays(0, 0));
    await open();
    expect(card().getByText("No lessons to mark")).toBeTruthy();
    expect(card().queryByText(/All marked|Done/)).toBeNull();
  });

  it("counts again when the admin comes back to the page, or asks to generate", async () => {
    h.lessons.loadCalendarData.mockResolvedValue(mondays(1, 3));
    await open();
    h.lessons.loadCalendarData.mockResolvedValue(mondays(1, 4));
    await act(async () => { window.dispatchEvent(new Event("focus")); await new Promise((r) => setTimeout(r, 0)); });
    expect(card().getByText("4 of 5")).toBeTruthy();
    h.lessons.loadCalendarData.mockResolvedValue(mondays(1, 5));
    await press(generateButton());
    expect(card().getByText("5 of 5")).toBeTruthy();
  });

  it("counts again after midnight, when the month's last lessons have come in", async () => {
    vi.setSystemTime(new Date("2026-12-31T23:59:00+08:00"));
    h.repo.fetchBillingPeriods.mockImplementation(closed("2026-11"));
    h.lessons.loadCalendarData.mockResolvedValue(mondays(1, 4, "2026-12"));
    await open();
    expect(card().getByText("Done so far")).toBeTruthy();
    vi.setSystemTime(new Date("2027-01-01T00:01:00+08:00"));
    h.lessons.loadCalendarData.mockResolvedValue(mondays(1, 3, "2026-12"));
    await press(button("Paid"));
    expect(card().getByText("3 of 4")).toBeTruthy();
    expect(card().queryByText("All marked")).toBeNull();
  });

  it("does not call lessons too old when the marking window could not be read", async () => {
    h.lessons.fetchMarkableFloor.mockResolvedValue("2026-11-01");
    const { unmount } = await open();
    fireEvent.change(monthInput(), { target: { value: "2026-08" } });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(card().getByText("Lessons this old can no longer be marked.")).toBeTruthy();
    unmount();
    h.lessons.fetchMarkableFloor.mockResolvedValue(null);
    await open();
    fireEvent.change(monthInput(), { target: { value: "2026-08" } });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(card().getByRole("alert").textContent).toContain("Could not count the lessons");
  });

  it("shows the engine's own list instead of the bar after a refused run", async () => {
    h.lessons.loadCalendarData.mockResolvedValue(mondays(1, 5));
    h.repo.fetchBillingRuns.mockImplementation(ok([run({ blocking: [{ class_id: "c1", class_title: "Tadpoles", session_date: "2026-11-02", unmarked_student_count: 1 }] })]));
    await open();
    expect(card().getByTestId("generate-blocked-reason").textContent).toContain("1 lesson unmarked");
    expect(card().queryByText("5 of 5")).toBeNull();
  });
});

it("explains how a month is billed without billing it", async () => {
  await open();
  await press(button("About closing a month"));
  expect(screen.getByText(/one invoice for all their children/).textContent).toMatch(/You bill a month by pressing Generate/);
  expect(h.api.generateInvoices).not.toHaveBeenCalled();
});

it.each([
  ["an error in red", { ok: false, json: { error: "3 lessons unmarked" } }, "Error: 3 lessons unmarked", /text-status-danger-text/],
  ["a success in green", { ok: true, json: { invoices_created: 3, sealed: true } }, /Created 3 invoice/, /text-status-success-text/],
])("a run ends with %s", async (_how, answer, words, colour) => {
  h.api.generateInvoices.mockResolvedValue(answer);
  await open();
  await press(generateButton());
  await press(button("Yes, generate"));
  expect(screen.getByText(words).className).toMatch(colour);
});

it("moves on to the next month by itself once the last one closes", async () => {
  h.api.generateInvoices.mockImplementation(async () => {
    h.repo.fetchBillingPeriods.mockImplementation(closed("2026-11"));
    return { ok: true, json: { invoices_created: 3, sealed: true } };
  });
  await open();
  await press(generateButton());
  await press(button("Yes, generate"));
  expect(closeTitle()).toBe("Close December 2026");
  expect(screen.getByText(/Created 3 invoice\(s\) for Nov 2026/)).toBeTruthy();
  expect(button("Past months 1 closed, latest Nov 2026")).toBeTruthy();
});

it("a money card shows exactly the invoices behind it, and a second press shows them all", async () => {
  await open();
  const asked = () => h.fetchInvoicePage.mock.lastCall![0].filters;
  await press(button("Claimed"));
  await press(button(/^Total outstanding/));
  expect(asked()).toEqual({ status: ["Outstanding", "Overdue", "Claimed"] });
  await press(button(/^Overdue S\$/));
  expect(asked()).toEqual({ status: ["Overdue"] });
  expect(button(/^Overdue S\$/).getAttribute("aria-pressed")).toBe("true");
  await press(button(/^Overdue S\$/));
  expect(asked()).toEqual({});
});

it("clears a claim from its own row, with the claim time that row showed", async () => {
  const at = "2026-12-20T02:03:04.567891+00:00";
  h.fetchInvoicePage.mockImplementation(async (query: InvoiceQuery) => ({
    rows: [invoice(1), invoice(2, { paid_claimed_at: at })], total: 2, scopeTotal: 2, offset: query.offset, revision: "1",
    summary: { total: { amount: 240, invoices: 2 }, overdue: { amount: 0, invoices: 0 }, claimed: { amount: 120, invoices: 1 } },
  }));
  const view = await open();
  const reads = h.fetchInvoicePage.mock.calls.length;
  await press(button("Not received"));
  expect(screen.getByText(/Parent 2 will see that you haven.t received S\$120\.00/)).toBeTruthy();
  await press(button("Yes, not received"));
  expect(h.rpc.markInvoiceNotReceived.mock.calls).toEqual([["inv-2", at]]);
  expect(h.fetchInvoicePage.mock.calls.length).toBeGreaterThan(reads);
  view.unmount();
  h.levels = { billing: "view", operations: "edit" };
  await open();
  expect(screen.queryByRole("button", { name: "Not received" })).toBeNull();
});

it("directs limited billing editors to an authorised reviewer without disclosing family details", async () => {
  h.active = true;
  h.levels = { ...h.levels, billing: "edit", packages: "view" };
  await open();
  expect(screen.getByText(/family reviews require/i)).toBeTruthy();
});

describe("lessons recorded after billing", () => {
  const late = { ...child, student_name: "Noah Lim", billing_month: "2026-11" };
  const report = () => screen.queryByTestId("orphan-report")?.textContent ?? "";
  const NONE = "No lessons recorded after billing need attention.";

  it.each([
    ["closes the month", async () => ({ ok: true, json: { invoices_created: 3, sealed: true } })],
    ["fails", async () => { throw new Error("offline"); }],
  ])("the list is read again when a run %s, without leaving the page", async (_name, run) => {
    h.api.generateInvoices.mockImplementation(run);
    await open();
    expect(screen.getByText(NONE)).toBeTruthy();
    h.rpc.unbilledSealedLessons.mockImplementation(ok([late]));
    await press(generateButton());
    await press(button("Yes, generate"));
    expect(report()).toContain("Noah Lim");
    expect(screen.queryByText(NONE)).toBeNull();
  });

  it("says it is still checking, never that there are none", async () => {
    h.rpc.unbilledSealedLessons.mockImplementation(never);
    await open();
    expect(screen.getByText("Checking for lessons recorded after billing…")).toBeTruthy();
    expect(screen.queryByText(NONE)).toBeNull();
  });

  it("a failed check says so, and Try again reads the list", async () => {
    h.rpc.unbilledSealedLessons.mockImplementation(refused);
    await open();
    expect(screen.getByText(/Could not check for lessons recorded after billing: offline/)).toBeTruthy();
    expect(screen.queryByText(NONE)).toBeNull();
    h.rpc.unbilledSealedLessons.mockImplementation(ok([late]));
    await press(button("Check again for lessons recorded after billing"));
    expect(report()).toContain("Noah Lim");
    expect(screen.queryByText(/Could not check for lessons/)).toBeNull();
  });

  it("a failed check after a run keeps the earlier list and says it may be out of date", async () => {
    h.rpc.unbilledSealedLessons.mockImplementation(ok([late]));
    await open();
    h.rpc.unbilledSealedLessons.mockImplementation(refused);
    await press(generateButton());
    await press(button("Yes, generate"));
    expect(report()).toContain("Noah Lim");
    expect(screen.getByText(/The list below may be out of date/)).toBeTruthy();
  });

  it("a typed amount is cleared whenever the list is read again, because the lessons may differ", async () => {
    h.rpc.unbilledSealedLessons.mockImplementation(ok([{ ...late, lessons: 1 }]));
    await open();
    const amount = () => screen.getByLabelText("Amount received for Noah Lim") as HTMLInputElement;
    fireEvent.change(amount(), { target: { value: "35" } });
    expect(button("Paid outside SwimChapter").disabled).toBe(false);
    await press(generateButton());
    await press(button("Yes, generate"));
    expect(amount().value).toBe("");
    expect(button("Paid outside SwimChapter").disabled).toBe(true);
  });

  it("a slow settlement check can't replace a newer list", async () => {
    let answer!: (value: unknown) => void;
    h.rpc.unbilledSealedLessons.mockImplementation(ok([{ ...late, student_name: "Old Line" }]));
    await open();
    h.rpc.unbilledSealedLessons.mockImplementationOnce(() => new Promise((r) => { answer = r; }));
    await press(button("Write off"));
    h.rpc.unbilledSealedLessons.mockImplementation(ok([{ ...late, student_id: "s9" }]));
    await press(generateButton());
    await press(button("Yes, generate"));
    await act(async () => { answer({ data: [], error: null }); await new Promise((r) => setTimeout(r, 0)); });
    expect(report()).toContain("Noah Lim");
  });

  it("a run started before the school was known still refreshes the list", async () => {
    let profile!: (value: unknown) => void;
    let run!: (value: unknown) => void;
    h.repo.fetchProfile.mockImplementation(() => new Promise((r) => { profile = r; }));
    h.api.generateInvoices.mockImplementation(() => new Promise((r) => { run = r; }));
    await open();
    await press(generateButton());
    await press(button("Yes, generate"));
    const tick = () => new Promise((r) => setTimeout(r, 0));
    await act(async () => { profile({ data: { role: "coach", tenant_id: "tenant-A" }, error: null }); await tick(); });
    h.rpc.unbilledSealedLessons.mockImplementation(ok([late]));
    await act(async () => { run({ ok: true, json: { invoices_created: 1, sealed: true } }); await tick(); });
    expect(report()).toContain("Noah Lim");
  });

  it.each([
    ["an error with no message", async () => ({ data: null, error: { message: "" } })],
    ["no list at all", ok(null)],
  ])("%s is a failed check, not an empty list", async (_name, answer) => {
    await open();
    h.rpc.unbilledSealedLessons.mockImplementation(answer);
    await press(generateButton());
    await press(button("Yes, generate"));
    expect(screen.queryByText(NONE)).toBeNull();
    expect(button("Check again for lessons recorded after billing")).toBeTruthy();
  });

  it.each([["an empty list", []], ["a list with lessons", [late]]])("from the moment a run starts, %s is being checked", async (_name, rows) => {
    h.rpc.unbilledSealedLessons.mockImplementation(ok(rows));
    await open();
    h.repo.fetchPendingDebits.mockImplementation(never);
    await press(generateButton());
    await press(button("Yes, generate"));
    expect(screen.queryByText(NONE)).toBeNull();
    expect(screen.getByText("Checking for lessons recorded after billing…")).toBeTruthy();
    const locked = [screen.queryByLabelText("Amount received for Noah Lim"), ...screen.queryAllByRole("button", { name: /^(Paid outside SwimChapter|Write off)$/ })];
    expect(locked.every((control) => control === null || control.matches(":disabled"))).toBe(true);
  });

  it("shows nothing when the page has no business to check", async () => {
    h.repo.fetchProfile.mockImplementation(ok({ role: "platform_admin", tenant_id: null }));
    await open();
    expect(screen.queryByText(NONE)).toBeNull();
    expect(screen.queryByText(/Checking for lessons recorded/)).toBeNull();
  });
});
