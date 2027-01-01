import React from "react";
import { Linking, Platform } from "react-native";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { SCHOOL, sampleFamily } from "./testing/sampleFamily";

const mockParams: { now: Record<string, string> } = { now: {} };
const mockPush = jest.fn();
let mockFocus: () => void = () => undefined;
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    router: { push: (...a: unknown[]) => mockPush(...a), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
    useLocalSearchParams: () => mockParams.now,
    useFocusEffect: (cb: () => void) =>
      useEffect(() => {
        mockFocus = cb;
        cb();
      }, [cb]),
  };
});
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null, Feather: () => null }));
jest.mock("@/components/Toast", () => () => null);
jest.mock("@/components/ReleaseVersion", () => ({ ReleaseVersion: () => null }));
jest.mock("qrcode", () => ({ __esModule: true, default: { toDataURL: async (p: string) => `data:${p}` } }));
jest.mock("@/lib/paynow", () => ({
  ...jest.requireActual("@/lib/paynow"),
  buildPayNowPayload: (p: { amount: number; reference: string }) => `${p.amount}|${p.reference}`,
}));
jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: a parent screen test reached the real supabase client");
});
jest.mock("@/lib/lessonDates", () => ({ ...jest.requireActual("@/lib/lessonDates"), todayInSg: () => "2026-12-23" }));
jest.mock("@/lib/timeOfDay", () => ({ ...jest.requireActual("@/lib/timeOfDay"), nowMinutesInSg: (at?: Date) => (at ? jest.requireActual("@/lib/timeOfDay").nowMinutesInSg(at) : 600) }));

const mockStore = {
  session: { id: "me", fullName: "Mei Ling Tan", email: "meiling@swimsync.test", role: "parent" },
  showToast: jest.fn(),
  setPaymentsDue: jest.fn(),
  clearSession: jest.fn(),
};
const mockSignedIn: { now: { id: string } | null } = { now: { id: "me" } };
jest.mock("@/store/useAppStore", () => ({ useAppStore: Object.assign((pick: (s: unknown) => unknown) => pick(mockStore), { getState: () => ({ session: mockSignedIn.now }) }) }));

type Answer = { data: unknown; error: unknown };
const mockDb: { rows: ReturnType<typeof sampleFamily>; fail: Set<string>; calls: unknown[][]; answers: Record<string, () => Answer | Promise<Answer>> } = {
  rows: sampleFamily(), fail: new Set(), calls: [], answers: {},
};
const mockTenant = { display_name: "Splash Swim School", paynow_qr_url: null as string | null, paynow_uen: "202312345K" as string | null, paynow_mobile: null };
function mockRead(name: string, value: () => unknown) {
  return async (...args: unknown[]) => {
    mockDb.calls.push([name, ...args]);
    if (mockDb.fail.has(name)) return { data: [], error: { message: "offline" } };
    if (mockDb.answers[name]) return mockDb.answers[name]();
    return { data: value(), error: null };
  };
}
jest.mock("./dao/family.repo", () => ({
  PAST_LIMIT: 200,
  fetchParent: mockRead("fetchParent", () => mockDb.rows.parent),
  fetchSchools: mockRead("fetchSchools", () => mockDb.rows.schools),
  fetchTrials: mockRead("fetchTrials", () => mockDb.rows.trials),
  fetchMakeups: mockRead("fetchMakeups", () => mockDb.rows.makeups),
  fetchNotices: mockRead("fetchNotices", () => mockDb.rows.notices),
  fetchChargeTerms: mockRead("fetchChargeTerms", () => mockDb.rows.terms),
  fetchMissDecision: mockRead("fetchMissDecision", () => []),
  fetchHolidays: mockRead("fetchHolidays", () => mockDb.rows.holidays),
  fetchSessions: mockRead("fetchSessions", () => mockDb.rows.sessions),
  fetchPastLessons: mockRead("fetchPastLessons", () => mockDb.rows.past),
  fetchFutureHolidays: mockRead("fetchFutureHolidays", () => []),
  fetchGradeScales: mockRead("fetchGradeScales", () => mockDb.rows.scales),
  fetchSkillProgress: mockRead("fetchSkillProgress", () => mockDb.rows.progress),
  fetchClaims: mockRead("fetchClaims", () => mockDb.rows.claims),
  fetchInvoices: mockRead("fetchInvoices", () => mockDb.rows.invoices),
  fetchPackages: mockRead("fetchPackages", () => mockDb.rows.packages),
  fetchProducts: mockRead("fetchProducts", () => mockDb.rows.products),
  fetchCreditNotes: mockRead("fetchCreditNotes", () => mockDb.rows.credits),
  fetchRewards: mockRead("fetchRewards", () => mockDb.rows.rewards),
  fetchLessonInvoice: mockRead("fetchLessonInvoice", () => []),
  fetchLessonPackage: mockRead("fetchLessonPackage", () => []),
  fetchItemPackages: mockRead("fetchItemPackages", () => []),
  fetchInvoiceForPay: mockRead("fetchInvoiceForPay", () => ({
    net_amount: "160.00", reference_number: "INV-2026-0142", status: "outstanding", paid_claimed_at: null, tenants: mockTenant,
  })),
  fetchPackageForPay: mockRead("fetchPackageForPay", () => ({
    amount_payable: "330.00", reference_number: "PKG-2026-0040", status: "pending", paid_claimed_at: null, tenants: mockTenant,
  })),
  insertPackageRequest: mockRead("insertPackageRequest", () => ({ id: "new-pack" })),
  cancelPackageRequest: mockRead("cancelPackageRequest", () => [{ id: "new-pack" }]),
  fetchSignupJoinCode: async () => ({ data: { id: "parent-1", signup_join_code: null } }),
}));
jest.mock("./dao/family.rpc", () => ({
  fetchLessonBilling: mockRead("fetchLessonBilling", () => false),
  fetchFamilyEstimates: mockRead("fetchFamilyEstimates", () => []),
  fetchLessonFunding: mockRead("fetchLessonFunding", () => "unknown"),
  fetchLiveBalances: mockRead("fetchLiveBalances", () => mockDb.rows.balances),
  fetchClassPrices: mockRead("fetchClassPrices", () => mockDb.rows.prices),
  fetchLessonCoaches: mockRead("fetchLessonCoaches", () => mockDb.rows.coaches),
  fetchPackageUsage: mockRead("fetchPackageUsage", () => []),
  fetchLiveBalance: mockRead("fetchLiveBalance", () => mockDb.rows.balances.slice(0, 1)),
  fetchReferrals: mockRead("fetchReferrals", () => []),
  claimInvoicePaid: mockRead("claimInvoicePaid", () => "now"),
  claimPackagePaid: mockRead("claimPackagePaid", () => "now"),
  fetchMissCosts: mockRead("fetchMissCosts", () => []),
  recordAbsence: mockRead("recordAbsence", () => "notice"),
  withdrawAbsence: mockRead("withdrawAbsence", () => "now"),
  dismissStudentClaim: mockRead("dismissStudentClaim", () => null),
}));
const mockEmail = jest.fn(async (_id: string): Promise<{ error: unknown }> => ({ error: null }));
jest.mock("./dao/family.api", () => ({ emailPackageRequest: (id: string) => mockEmail(id) }));
const mockSignOut = jest.fn(async () => ({ error: null }));
jest.mock("./dao/family.auth", () => ({ signOut: () => mockSignOut() }));

import Home from "@/app/(parent)/home/index";
import Lessons from "@/app/(parent)/attendance/index";
import Payments from "@/app/(parent)/billing/index";
import Account from "@/app/(parent)/profile/index";
import ChildPage from "@/app/(parent)/home/child/[id]";

const sent = (name: string) => mockDb.calls.filter((c) => c[0] === name).map((c) => c.slice(1));
const press = (label: string | RegExp) => fireEvent.press(screen.getAllByRole("button", { name: label }).at(-1)!);
const settle = () => act(async () => {});
const toast = () => mockStore.showToast.mock.calls.map((c) => c[0]);

beforeEach(() => {
  jest.clearAllMocks();
  jest.replaceProperty(Platform, "OS", "web");
  Object.assign(mockDb, { rows: sampleFamily(), fail: new Set(), calls: [], answers: {} });
  Object.assign(mockTenant, { paynow_uen: "202312345K", paynow_qr_url: null });
  mockParams.now = {};
  mockSignedIn.now = { id: "me" };
});
afterEach(() => jest.restoreAllMocks());

async function open(Screen: React.ComponentType) {
  render(<Screen />);
  await settle();
}

describe("Home", () => {
  it("what a parent asks first: when, who, where, what to pay, and what is off", async () => {
    await open(Home);
    for (const text of ["Sat 26 Dec", "Ava, 9:00 AM to 9:45 AM", "S$160.00", "Ben's lesson tomorrow is cancelled"]) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(mockStore.setPaymentsDue).toHaveBeenLastCalledWith(1);
  });

  it("a page still loading at sign-out never puts the old parent's red number back", async () => {
    mockSignedIn.now = null;
    await open(Home);
    expect(mockStore.setPaymentsDue).not.toHaveBeenCalled();
  });

  it("the lessons and holidays read reach as far as the furthest booking", async () => {
    const cls = mockDb.rows.parent.parent_students[0].students!.student_class_enrolments[0].classes!;
    mockDb.rows.trials.push({ student_id: "ben", session_date: "2027-02-06", classes: cls });
    await open(Home);
    expect(sent("fetchSessions")[0][2]).toBe("2027-02-06");
    expect(sent("fetchHolidays")[0][2]).toBe("2027-02-06");
  });

  it("a child's card opens their page", async () => {
    await open(Home);
    fireEvent.press(screen.getByTestId("child-card-ben"));
    expect(mockPush).toHaveBeenCalledWith("/(parent)/home/child/ben");
  });

  it("a class with no price yet sends the parent to the school, not S$0.00", async () => {
    const ben = mockDb.rows.parent.parent_students[1].students!;
    mockDb.rows.prices = [{ class_id: ben.student_class_enrolments[0].classes!.id, price_per_lesson: 0 }];
    await open(Home);
    expect(screen.queryByText(/S\$0\.00/)).toBeNull();
    expect(screen.getByText("Ask the school for the price")).toBeTruthy();
  });

  it("a claim the school refused can be closed; one that fails to close says so", async () => {
    mockDb.rows.claims = [{ id: "q", claimed_name: "Leo", status: "declined", created_at: "2026-12-20T09:00:00+08:00" }];
    mockDb.fail.add("dismissStudentClaim");
    await open(Home);
    press("Close");
    await settle();
    expect(sent("dismissStudentClaim")).toEqual([["q"]]);
    expect(toast()).toEqual(["That message could not be closed. Try again."]);
  });
});

describe("a read that fails is an error, never S$0.00 or an empty list", () => {
  const READS = [
    "fetchParent", "fetchSchools", "fetchTrials", "fetchMakeups", "fetchNotices", "fetchHolidays", "fetchSessions", "fetchPastLessons",
    "fetchGradeScales", "fetchSkillProgress", "fetchClaims", "fetchInvoices", "fetchPackages", "fetchProducts", "fetchCreditNotes",
    "fetchLiveBalances", "fetchClassPrices",
  ];
  it.each(READS)("%s", async (read) => {
    mockDb.fail.add(read);
    await open(Payments);
    expect(screen.getByText("This page could not be loaded")).toBeTruthy();
    expect(screen.queryByText("Nothing to pay")).toBeNull();
    expect(mockStore.setPaymentsDue).not.toHaveBeenCalled();
    mockDb.fail.clear();
    press("Try again");
    await settle();
    expect(screen.getByText("Ben, 4 lessons in November")).toBeTruthy();
    expect(screen.queryByText("This page could not be loaded")).toBeNull();
  });

  it("rewards that can't be read never stop a parent paying or telling the school", async () => {
    mockDb.fail.add("fetchRewards");
    await open(Payments);
    expect(screen.getByText("Ben, 4 lessons in November")).toBeTruthy();
    fireEvent.press(screen.getByText("Invite a friend"));
    await settle();
    expect(screen.getByText("Your rewards could not be loaded.")).toBeTruthy();
  });

  it("after a good load, a failed one keeps the page and says it may be old", async () => {
    await open(Home);
    mockDb.fail.add("fetchInvoices");
    await act(async () => mockFocus());
    expect(screen.getByText("This page may be out of date")).toBeTruthy();
    expect(screen.getByText("S$160.00")).toBeTruthy();
  });

  it("a slow first answer never replaces a newer one", async () => {
    let release = (_: Answer) => {};
    mockDb.answers.fetchInvoices = () => new Promise<Answer>((done) => { release = done; });
    await open(Home);
    delete mockDb.answers.fetchInvoices;
    await act(async () => mockFocus());
    expect(screen.getByText("S$160.00")).toBeTruthy();
    await act(async () => release({ data: [], error: null }));
    expect(screen.getByText("S$160.00")).toBeTruthy();
  });

  it("a slow answer on one page never puts back the number another page has cleared", async () => {
    let release = (_: Answer) => {};
    const unpaid = { data: [mockDb.rows.invoices[0]], error: null };
    mockDb.answers.fetchInvoices = () => new Promise<Answer>((done) => { release = done; });
    await open(Home);
    mockDb.answers.fetchInvoices = () => ({ data: [], error: null });
    await open(Payments);
    expect(mockStore.setPaymentsDue).toHaveBeenLastCalledWith(0);
    await act(async () => release(unpaid));
    expect(mockStore.setPaymentsDue).toHaveBeenLastCalledWith(0);
  });
});

describe("can't make it", () => {
  const openSheet = async () => {
    await open(Home);
    press("Can't make it");
  };

  it("nothing is sent until the parent has read the days back and said yes", async () => {
    await openSheet();
    expect(screen.getByText("Ava can't make it")).toBeTruthy();
    fireEvent.press(screen.getByText("Sat 9 Jan, 9:00 AM"));
    press("Tell the school, 2 lessons");
    expect(screen.getByText("Tell the school Ava will be absent?")).toBeTruthy();
    expect(sent("recordAbsence")).toEqual([]);
    press("Yes, tell the school");
    await settle();
    expect(sent("recordAbsence")).toEqual([["ava", "stroke", "2026-12-26"], ["ava", "stroke", "2027-01-09"]]);
    expect(screen.queryByText("Ava can't make it")).toBeNull();
    expect(toast()).toEqual(["Saved. The school can see it."]);
  });

  it("only what changed is sent, and taking one back names that one message", async () => {
    mockDb.rows.notices = [
      { id: "n-9", student_id: "ava", class_id: "stroke", session_date: "2027-01-09", source: "parent" },
      { id: "n-16", student_id: "ava", class_id: "stroke", session_date: "2027-01-16", source: "parent" },
    ];
    await openSheet();
    fireEvent.press(screen.getByText("Sat 9 Jan, 9:00 AM"));
    press("Tell the school, 1 lesson");
    expect(screen.getByText("Coming after all: Sat 9 Jan, 9:00 AM")).toBeTruthy();
    press("Yes, tell the school");
    await settle();
    expect(sent("recordAbsence")).toEqual([["ava", "stroke", "2026-12-26"]]);
    expect(sent("withdrawAbsence")).toEqual([["n-9"]]);
  });

  it("nothing ticked: nothing to send", async () => {
    await openSheet();
    fireEvent.press(screen.getAllByText("Sat 26 Dec, 9:00 AM").at(-1)!);
    expect(screen.getByRole("button", { name: "Tick a lesson first" }).props.accessibilityState.disabled).toBe(true);
  });

  it("a day the school refuses is named with its reason, the others are kept, and the sheet stays", async () => {
    let n = 0;
    mockDb.answers.recordAbsence = () =>
      ++n === 1 ? { data: null, error: { code: "P0001", message: "this lesson has already started. Contact the school instead" } } : { data: "x", error: null };
    await openSheet();
    fireEvent.press(screen.getByText("Sat 2 Jan, 9:00 AM"));
    press("Tell the school, 2 lessons");
    press("Yes, tell the school");
    await settle();
    expect(screen.getAllByText("Sat 26 Dec, 9:00 AM: this lesson has already started. Contact the school instead.").length).toBeGreaterThan(0);
    expect(sent("recordAbsence")).toHaveLength(2);
    expect(screen.getByText("Ava can't make it")).toBeTruthy();
    expect(toast()).toEqual(["Some lessons were not saved."]);
  });

  it("a dropped connection says it was not saved, never the raw error", async () => {
    mockDb.answers.recordAbsence = () => Promise.reject(new TypeError("Failed to fetch"));
    await openSheet();
    press("Tell the school, 1 lesson");
    press("Yes, tell the school");
    await settle();
    expect(screen.getAllByText("Sat 26 Dec, 9:00 AM: it could not be saved. Check your connection and try again.").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Failed to fetch/)).toBeNull();
  });

  it("Home shows a message already sent, and takes it back in one press", async () => {
    mockDb.rows.notices = [{ id: "n-26", student_id: "ava", class_id: "stroke", session_date: "2026-12-26", source: "parent" }];
    await open(Home);
    expect(screen.getByText("Ava will be absent on Sat 26 Dec")).toBeTruthy();
    press("Ava can come after all");
    await settle();
    expect(sent("withdrawAbsence")).toEqual([["n-26"]]);
    expect(toast()).toEqual(["Saved. Ava is coming."]);
  });

  it("a message the school adds while the list is open is never taken back by accident", async () => {
    mockDb.answers.recordAbsence = () => ({ data: null, error: { code: "P0001", message: "that lesson was cancelled." } });
    await open(Home);
    press("Can't make it");
    mockDb.rows.notices.push({ id: "school-1", student_id: "ava", class_id: "stroke", session_date: "2027-01-09", source: "school" });
    press(/^Tell the school/);
    await act(async () => press("Yes, tell the school"));
    expect(screen.getAllByText(/that lesson was cancelled\./).length).toBeGreaterThan(0);
    press(/^Tell the school/);
    await act(async () => press("Yes, tell the school"));
    expect(sent("withdrawAbsence")).toEqual([]);
  });

  it("an old untick never takes back a newer message", async () => {
    mockDb.rows.notices.push({ id: "n1", student_id: "ava", class_id: "stroke", session_date: "2027-01-02", source: "parent" });
    mockDb.answers.withdrawAbsence = () => ({ data: null, error: { code: "P0001", message: "that message was already taken back." } });
    await open(Home);
    press("Can't make it");
    fireEvent.press(screen.getByRole("checkbox", { name: /^Sat 26 Dec/ }));
    fireEvent.press(screen.getByRole("checkbox", { name: /^Sat 2 Jan/ }));
    mockDb.rows.notices = [{ id: "n2", student_id: "ava", class_id: "stroke", session_date: "2027-01-02", source: "school" }];
    await act(async () => press("Save"));
    expect(sent("withdrawAbsence")).toEqual([["n1"]]);
    expect(screen.getByRole("checkbox", { name: /^Sat 2 Jan/ })).toBeChecked();
    expect(screen.getByRole("button", { name: "Tick a lesson first" })).toBeTruthy();
  });

  it("two messages for one child on one day are told apart on Home", async () => {
    const ava = mockDb.rows.parent.parent_students[0].students!;
    ava.student_class_enrolments.push({ ...ava.student_class_enrolments[0], classes: { ...ava.student_class_enrolments[0].classes!, id: "dive", title: "Diving", start_time: "14:00:00", end_time: "14:45:00" } });
    for (const class_id of ["stroke", "dive"]) mockDb.rows.notices.push({ id: class_id, student_id: "ava", class_id, session_date: "2026-12-26", source: "parent" });
    await open(Home);
    expect(screen.getByText("Ava will be absent on Sat 26 Dec, 9:00 AM")).toBeTruthy();
    expect(screen.getByText("Ava will be absent on Sat 26 Dec, 2:00 PM")).toBeTruthy();
  });

  it("two lessons at the same time are told apart by class", async () => {
    const ava = mockDb.rows.parent.parent_students[0].students!;
    ava.student_class_enrolments.push({ ...ava.student_class_enrolments[0], classes: { ...ava.student_class_enrolments[0].classes!, id: "dive", title: "Diving" } });
    await open(Home);
    press("Can't make it");
    expect(screen.getByRole("checkbox", { name: /^Sat 26 Dec, 9:00 AM, Diving/ })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: /^Sat 26 Dec, 9:00 AM, Stroke School/ })).toBeTruthy();
  });

  it("a cancelled lesson can't be ticked", async () => {
    await open(Lessons);
    fireEvent.press(screen.getByTestId("next-ben:fins:2026-12-31"));
    press("Can't make it");
    fireEvent.press(screen.getByText("Thu 24 Dec, already cancelled"));
    expect(screen.getByRole("button", { name: "Tell the school, 1 lesson" })).toBeTruthy();
  });
});

describe("Payments", () => {
  it("Pay shows the bill's own amount and QR; nothing is claimed before the parent says the money was sent", async () => {
    await open(Payments);
    press("Pay");
    await settle();
    expect(screen.getByText("Pay S$160.00")).toBeTruthy();
    expect(screen.getByLabelText("PayNow QR code").props.source.uri).toBe("data:160|INV-2026-0142");
    press("I've paid");
    expect(screen.getByText("Have you sent S$160.00?")).toBeTruthy();
    expect(sent("claimInvoicePaid")).toEqual([]);
    mockDb.rows.invoices[0].paid_claimed_at = "2026-12-23T10:00:00+08:00";
    press("Yes, I've paid");
    await settle();
    expect(sent("claimInvoicePaid")).toEqual([["inv-nov"]]);
    expect(screen.queryByText("Pay S$160.00")).toBeNull();
    expect(screen.getByText("S$160.00 for November")).toBeTruthy();
    expect(mockStore.setPaymentsDue).toHaveBeenLastCalledWith(0);
  });

  it("a claim that fails says so and keeps the sheet open", async () => {
    mockDb.fail.add("claimInvoicePaid");
    await open(Payments);
    press("Pay");
    await settle();
    press("I've paid");
    press("Yes, I've paid");
    await settle();
    expect(screen.getByText("That could not be saved. Check your connection and try again.")).toBeTruthy();
    expect(screen.getByText("Pay S$160.00")).toBeTruthy();
    expect(toast()).toEqual([]);
  });

  it("no PayNow ID but a picture: the parent types the amount in. Neither: ask the school", async () => {
    Object.assign(mockTenant, { paynow_uen: null, paynow_qr_url: "https://pic" });
    await open(Payments);
    press("Pay");
    await settle();
    expect(screen.getByText(/Type in S\$160\.00 and the reference INV-2026-0142/)).toBeTruthy();
    screen.unmount();
    mockTenant.paynow_qr_url = null;
    await open(Payments);
    press("Pay");
    await settle();
    expect(screen.getByText(/has not set up PayNow here yet/)).toBeTruthy();
  });

  it("payment details that can't be read are an error, with no button to claim", async () => {
    mockDb.fail.add("fetchInvoiceForPay");
    await open(Payments);
    press("Pay");
    await settle();
    expect(screen.getByText(/could not be loaded/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "I've paid" })).toBeNull();
  });

  it("a one-child package asks who it is for, sends that child, and opens its QR", async () => {
    await open(Payments);
    fireEvent.press(screen.getByText("10 lessons, S$350.00"));
    press("Choose a child first");
    expect(sent("insertPackageRequest")).toEqual([]);
    press("Ben");
    mockDb.rows.packages.push({ ...mockDb.rows.packages[0], id: "new-pack", status: "pending", student_id: "ben", amount_payable: 330, discount_amount: 20 });
    press("Pay S$350.00");
    await settle();
    expect(sent("insertPackageRequest")).toEqual([["parent-1", "ten", "ben"]]);
    expect(mockEmail).toHaveBeenCalledWith("new-pack");
    expect(screen.getByText("Pay S$330.00")).toBeTruthy();
  });

  it("a school selling one-child and shared packages says which is which", async () => {
    await open(Payments);
    expect(screen.queryByText(/For one child/)).toBeNull();
    screen.unmount();
    mockDb.rows.products[1] = { ...mockDb.rows.products[0], id: "shared", single_child: false };
    await open(Payments);
    expect(screen.getByText(/For one child/)).toBeTruthy();
    expect(screen.getByText(/For all your children/)).toBeTruthy();
  });

  it("a shared package asks nothing and sends no child", async () => {
    mockDb.rows.products[0].single_child = false;
    mockDb.rows.parent.parent_students.shift();
    await open(Payments);
    fireEvent.press(screen.getByText("10 lessons, S$350.00"));
    expect(screen.queryByText("Who is it for?")).toBeNull();
    press("Pay S$350.00");
    await settle();
    expect(sent("insertPackageRequest")).toEqual([["parent-1", "ten", null]]);
  });

  it("the school's reason for refusing an order is shown as written; an email that fails does not undo the order", async () => {
    mockDb.answers.insertPackageRequest = () => ({ data: null, error: { code: "23514", message: "Ben already has a package waiting" } });
    await open(Payments);
    fireEvent.press(screen.getByText("10 lessons, S$350.00"));
    press("Ben");
    press("Pay S$350.00");
    await settle();
    expect(screen.getByText("Ben already has a package waiting")).toBeTruthy();
    delete mockDb.answers.insertPackageRequest;
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    mockEmail.mockRejectedValueOnce(new Error("down"));
    mockDb.rows.packages.push({ ...mockDb.rows.packages[0], id: "new-pack", status: "pending", student_id: "ben" });
    press("Pay S$350.00");
    await settle();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Pay S$330.00")).toBeTruthy();
  });

  it("cancelling an order asks first; one that changed meanwhile says it was not cancelled", async () => {
    mockDb.rows.packages.push({ ...mockDb.rows.packages[0], id: "new-pack", status: "pending", student_id: "ben" });
    mockDb.answers.cancelPackageRequest = () => ({ data: [], error: null });
    await open(Payments);
    press("Cancel this package");
    expect(sent("cancelPackageRequest")).toEqual([]);
    press("Yes, cancel it");
    await settle();
    expect(sent("cancelPackageRequest")).toEqual([["new-pack", null]]);
    expect(toast()).toEqual(["This package has changed, so it was not cancelled."]);
  });

  it("a lesson given back to the package is still listed, struck out and marked returned", async () => {
    const row = (lesson_date: string, reversed_at: string | null, missed = false) => ({
      lesson_date, reversed_at, missed, student_id: "ava", student_name: "Ava Lee", class_title: "Stroke", amount: mockDb.rows.packages[0].rate_per_lesson, source: "marking", applied_at: `${lesson_date}T10:00:00Z`,
    });
    const data = [row("2026-12-19", null), row("2026-12-12", "2026-12-13T10:00:00Z", true), row("2026-12-05", null, true)];
    mockDb.answers.fetchPackageUsage = () => ({ data, error: null });
    await open(Payments);
    press("Lessons used");
    await settle();
    expect(screen.getByText("Lessons left today")).toBeTruthy();
    expect(screen.getByText("6 of 10")).toBeTruthy();
    expect(screen.getAllByText("1 lesson")).toHaveLength(2);
    expect(screen.queryByText(/1 lesson, \d+ left/)).toBeNull();
    expect(screen.getByText("Returned")).toBeTruthy();
    expect(screen.getAllByText(/missed without notice/).map((t) => t.props.children)).toEqual(["Sat 5 Dec, missed without notice"]);
    expect(screen.getByText(/12 Dec/).props.className).toContain("line-through");
    expect(screen.getByText(/19 Dec/).props.className).not.toContain("line-through");
  });

  it("the lessons left are read again with the lessons used, and never shown from an old page", async () => {
    await open(Payments);
    mockDb.rows.balances[0].live_lessons_remaining = 5;
    press("Lessons used");
    await settle();
    expect(screen.getByText("5 of 10")).toBeTruthy();
    press("Close");
    mockDb.fail.add("fetchLiveBalance");
    press("Lessons used");
    await settle();
    expect(screen.getByText("The lessons used could not be loaded. Close this and try again.")).toBeTruthy();
    expect(screen.queryByText("Lessons left today")).toBeNull();
  });

  it("an order said to be paid can still be cancelled, with a warning about the money", async () => {
    mockDb.rows.packages.push({ ...mockDb.rows.packages[0], id: "new-pack", status: "pending", student_id: "ben", paid_claimed_at: "2026-12-23T09:00:00+08:00" });
    await open(Payments);
    press("Cancel this package");
    expect(screen.getByText(/You said this is paid\. Cancel it only if you have not sent the money\./)).toBeTruthy();
    press("Keep it");
    expect(sent("cancelPackageRequest")).toEqual([]);
    press("Cancel this package");
    press("Yes, cancel it");
    await settle();
    expect(sent("cancelPackageRequest")).toEqual([["new-pack", "2026-12-23T09:00:00+08:00"]]);
  });

  it("a paid package the school cancelled is still under Past payments, and says when it was cancelled", async () => {
    Object.assign(mockDb.rows.packages[0], { status: "cancelled", cancelled_at: "2026-12-20T10:00:00+08:00" });
    mockDb.rows.balances = [];
    await open(Payments);
    expect(screen.getByText("Cancelled")).toBeTruthy();
    press(/^Ava's 10 lessons/);
    expect(screen.getByText("PKG-2026-0031")).toBeTruthy();
    expect(screen.getByText("28 Nov 2026")).toBeTruthy();
    expect(screen.getByText("Cancelled by the school")).toBeTruthy();
    expect(screen.getByText("20 Dec 2026")).toBeTruthy();
  });

  it("the credit is the school's balance, with the reason", async () => {
    mockDb.rows.parent.parent_tenant_balances = [{ tenant_id: SCHOOL, credit_balance: 25 }];
    mockDb.rows.credits = [
      {
        id: "c1", tenant_id: SCHOOL, reference_number: "CN-1", amount: 40, status: "issued", original_status: "present", corrected_status: "absent",
        student_id: "ben", student_name: "Ben Tan", invoice_id: "inv-oct", applied_to_invoice_id: null, invoice_items: { session_date: "2026-10-15" }, credit_applications: [],
      },
    ];
    mockDb.rows.credits.push({ ...mockDb.rows.credits[0], id: "c0", status: "applied", applied_to_invoice_id: "inv-oct", invoice_items: { session_date: "2026-09-10" } });
    await open(Payments);
    expect(screen.getByText("S$25.00 comes off your next invoice")).toBeTruthy();
    expect(screen.getByText(/Ben was marked present on Thu 15 Oct by mistake\./)).toBeTruthy();
    expect(screen.queryByText(/10 Sep/)).toBeNull();
  });

  it("a correction says how much was used and how much is left", async () => {
    mockDb.rows.credits = [
      {
        id: "c1", tenant_id: SCHOOL, reference_number: "CN-1", amount: 30, status: "available", original_status: "present", corrected_status: "absent",
        student_id: "ben", student_name: "Ben Tan", invoice_id: "inv-oct", applied_to_invoice_id: null, invoice_items: { session_date: "2026-10-15" },
        credit_applications: [{ invoice_id: "inv-nov", amount: 20, reversed_at: null }],
      },
    ];
    mockParams.now = { invoice: "inv-oct" };
    await open(Payments);
    expect(screen.getByText("Thu 15 Oct, S$20.00 came off a later invoice, S$10.00 is still to come off")).toBeTruthy();
  });

  it("a package that has not started yet says when it starts; one that has ended says so", async () => {
    mockDb.rows.packages.push({ ...mockDb.rows.packages[0], id: "next", start_date: "2027-01-05" }, { ...mockDb.rows.packages[0], id: "gone", expires_on: "2026-12-01" });
    mockDb.rows.balances.push({ ...mockDb.rows.balances[0], parent_package_id: "next" }, { ...mockDb.rows.balances[0], parent_package_id: "gone" });
    await open(Payments);
    expect(screen.getByText("Starts 5 Jan 2027. Use by 20 Mar 2027")).toBeTruthy();
    expect(screen.getByText("Use by 20 Mar 2027")).toBeTruthy();
    expect(screen.getByText("Ended 1 Dec 2026")).toBeTruthy();
  });

  it("a payment being checked still shows its school, reference and lessons", async () => {
    mockDb.rows.invoices[0].paid_claimed_at = "2026-12-23T09:00:00+08:00";
    await open(Payments);
    expect(screen.getByText(/INV-2026-0142/)).toBeTruthy();
    press("See each lesson");
    expect(screen.getAllByText(/^(Thu|Sat) \d+ Nov, Ben$/)).toHaveLength(4);
    expect(screen.queryByText("To pay")).toBeNull();
    expect(screen.getByText("The school is checking your payment")).toBeTruthy();
  });

  it("two orders of the same size say which classes each is for", async () => {
    const order = (id: string, name: string) => ({ ...mockDb.rows.packages[0], id, status: "pending" as const, class_categories: { name } });
    mockDb.rows.packages.push(order("a", "group"), order("b", "private"));
    await open(Payments);
    expect(screen.getByText("For group classes")).toBeTruthy();
    expect(screen.getByText("For private classes")).toBeTruthy();
    fireEvent.press(screen.getAllByRole("button", { name: "Cancel this package" })[1]);
    expect(screen.getByText(/For private classes, /)).toBeTruthy();
  });

  it("an order that is saved but can't be shown yet says so, and opens once the page loads", async () => {
    await open(Payments);
    press(/^10 lessons/);
    press("Ava");
    mockDb.fail.add("fetchPackages");
    await act(async () => press(/^Pay S\$350/));
    expect(toast()).toContain("Your order is saved. Open Payments again to pay.");
    expect(sent("insertPackageRequest")).toHaveLength(1);
  });

  it("an order that finishes late never takes over another payment the parent has opened", async () => {
    let release = (_: { error: unknown }) => {};
    mockEmail.mockImplementationOnce(() => new Promise((done) => { release = done; }));
    await open(Payments);
    press(/^10 lessons/);
    press("Ava");
    press(/^Pay S\$350/);
    await settle();
    press("Close");
    press("Pay");
    await settle();
    expect(screen.getByText("Pay S$160.00")).toBeTruthy();
    await act(async () => release({ error: null }));
    await settle();
    expect(screen.getByText("Pay S$160.00")).toBeTruthy();
    expect(sent("fetchPackageForPay")).toEqual([]);
  });

  it("a package without an end date says so before it is paid", async () => {
    mockDb.rows.packages.push({ ...mockDb.rows.packages[0], id: "forever", status: "pending", amount_payable: 330, no_expiry: true, expires_on: null, confirmed_at: null });
    await open(Payments);
    expect(within(screen.getByTestId("bill-forever")).getByText("No end date")).toBeTruthy();
    const before = screen.getAllByText("No end date").length;
    fireEvent.press(within(screen.getByTestId("bill-forever")).getByRole("button", { name: "Pay" }));
    await settle();
    expect(screen.getAllByText("No end date").length).toBe(before + 1);
  });

  it("a package that costs nothing asks for no transfer", async () => {
    mockDb.rows.packages.push({ ...mockDb.rows.packages[0], id: "free", status: "pending", amount_payable: 0 });
    mockDb.answers.fetchPackageForPay = () => ({
      data: { amount_payable: 0, reference_number: "PKG-1", status: "pending", paid_claimed_at: null, tenants: mockTenant }, error: null,
    });
    await open(Payments);
    expect(screen.getByText("Nothing to pay. The lessons are ready to use once the school confirms it.")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Pay" })).toHaveLength(1);
    expect(mockStore.setPaymentsDue).toHaveBeenLastCalledWith(1);
    screen.unmount();
    mockParams.now = { payPackage: "free" };
    await open(Payments);
    await settle();
    expect(screen.getByText("Nothing to pay. The lessons are ready to use once the school confirms this package.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "I've paid" })).toBeNull();
  });

  it("a bill that changes while its payment is open shows the new amount", async () => {
    await open(Payments);
    press("Pay");
    await settle();
    expect(screen.getByText("Pay S$160.00")).toBeTruthy();
    mockDb.rows.invoices[0].net_amount = 120;
    mockDb.answers.fetchInvoiceForPay = () => ({
      data: { net_amount: "120.00", reference_number: "INV-2026-0142", status: "outstanding", paid_claimed_at: null, tenants: mockTenant }, error: null,
    });
    mockDb.fail.add("claimInvoicePaid");
    press("I've paid");
    await act(async () => press("Yes, I've paid"));
    await settle();
    expect(screen.getByText("Pay S$120.00")).toBeTruthy();
    expect(screen.queryByText("Pay S$160.00")).toBeNull();
  });

  it("with two schools, a package and its payment say which school", async () => {
    mockDb.rows.schools.push({ ...mockDb.rows.schools[0], tenant_id: "two", tenants: { ...mockDb.rows.schools[0].tenants!, display_name: "Harbour Swim" } });
    mockDb.rows.packages.push({ ...mockDb.rows.packages[0], id: "p-two", tenant_id: "two" });
    mockDb.rows.balances.push({ ...mockDb.rows.balances[0], parent_package_id: "p-two", tenant_id: "two" });
    await open(Payments);
    expect(screen.getAllByText("Harbour Swim").length).toBe(2);
    expect(screen.getByText("Package, Harbour Swim")).toBeTruthy();
    press("Lessons used");
    expect(screen.getByText(/PKG-2026-0031, 10 lessons for S\$350\.00, Harbour Swim/)).toBeTruthy();
  });

  it("nothing to pay promises an invoice only when lessons are billed by the month", async () => {
    mockDb.rows.invoices = [];
    await open(Payments);
    expect(screen.getByText("December's invoice comes in early January.")).toBeTruthy();
    screen.unmount();
    mockDb.rows.parent.parent_students.pop();
    await open(Payments);
    expect(screen.getByText("Lessons come out of your package.")).toBeTruthy();
  });

  it("the reason one package was refused is not shown on another", async () => {
    mockDb.answers.insertPackageRequest = () => ({ data: null, error: { code: "23514", message: "Not for this family." } });
    await open(Payments);
    press(/^10 lessons/);
    press("Ava");
    await act(async () => press(/^Pay S\$350/));
    expect(screen.getByText("Not for this family.")).toBeTruthy();
    press("Close");
    press(/^5 lessons/);
    expect(screen.queryByText("Not for this family.")).toBeNull();
  });

  it("an old invoice lists every line, and a link to an unpaid one opens its payment", async () => {
    mockParams.now = { invoice: "inv-oct" };
    await open(Payments);
    expect(screen.getByText("INV-2026-0117")).toBeTruthy();
    expect(screen.getAllByText("S$40.00")).toHaveLength(5);
    screen.unmount();
    mockParams.now = { payInvoice: "inv-nov" };
    await open(Payments);
    expect(screen.getByText("Pay S$160.00")).toBeTruthy();
  });

  it("a bill's own link and its payment link each open their popup", async () => {
    mockParams.now = { invoice: "inv-nov" };
    await open(Payments);
    expect(screen.getAllByText(/^(Thu|Sat) \d+ Nov, Ben$/)).toHaveLength(4);
    press("Close");
    mockParams.now = { payInvoice: "inv-nov" };
    screen.rerender(<Payments />);
    await settle();
    expect(screen.getByText("Pay S$160.00")).toBeTruthy();
  });

  it("friends invited at another school are not shown under this one", async () => {
    mockDb.answers.fetchReferrals = () => ({
      data: [
        { tenant_id: SCHOOL, referee_first_name: "Grace", status: "pending", created_at: "2026-12-01" },
        { tenant_id: "other", referee_first_name: "Hana", status: "pending", created_at: "2026-12-02" },
      ],
      error: null,
    });
    await open(Payments);
    expect(sent("fetchReferrals")).toEqual([]);
    fireEvent.press(screen.getByText("Invite a friend"));
    await settle();
    expect(screen.getByText("REF-ER4BU")).toBeTruthy();
    expect(screen.getByText("Grace")).toBeTruthy();
    expect(screen.queryByText("Hana")).toBeNull();
  });
});

describe("Lessons", () => {
  it("Everyone or one child, coming up or past", async () => {
    await open(Lessons);
    expect(screen.getAllByTestId(/^next-/)).toHaveLength(8);
    press("Ben");
    expect(screen.getAllByTestId(/^next-/).every((r) => String(r.props.testID).startsWith("next-ben:"))).toBe(true);
    press("Past");
    expect(screen.getAllByTestId(/^past-/).every((r) => String(r.props.testID).startsWith("past-ben:"))).toBe(true);
  });

  it("a child whose lessons are older than the page reaches is not told there were none", async () => {
    const bens = mockDb.rows.past.find((l) => l.attendance[0].student_id === "ben")!;
    mockDb.rows.past = Array.from({ length: 200 }, (_, i) => ({ ...bens, id: `ben-${i}` }));
    mockParams.now = { seg: "past", who: "ava" };
    await open(Lessons);
    expect(screen.queryByText("No lessons marked yet")).toBeNull();
    expect(screen.getByText("No recent lessons")).toBeTruthy();
    expect(screen.getByText(/Older lessons are not shown here/)).toBeTruthy();
  });

  it("no past lessons: waiting to be marked, not started yet, and no class are told apart", async () => {
    mockDb.rows.past = [];
    mockParams.now = { seg: "past", who: "ava" };
    await open(Lessons);
    expect(screen.getByText("No lessons marked yet")).toBeTruthy();
    mockDb.rows.parent.parent_students[0].students!.student_class_enrolments[0].enrolled_at = "2026-12-22T09:00:00+08:00";
    await act(async () => mockFocus());
    expect(screen.getByText("No lessons have taken place yet")).toBeTruthy();
    mockDb.rows.parent.parent_students[0].students!.student_class_enrolments = [];
    await act(async () => mockFocus());
    expect(screen.getByText("No past lessons yet")).toBeTruthy();
  });

  it("a past lesson says who taught it; a name that can't be read blocks nothing and is not guessed", async () => {
    mockDb.rows.coaches[7].coach_name = "Priya Nair";
    mockParams.now = { seg: "past" };
    await open(Lessons);
    expect(sent("fetchLessonCoaches")).toEqual([[["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"]]]);
    fireEvent.press(screen.getByTestId("past-ben:p8"));
    await settle();
    expect(screen.getByText("Coach Priya Nair")).toBeTruthy();
    screen.unmount();
    mockDb.fail.add("fetchLessonCoaches");
    await open(Lessons);
    fireEvent.press(screen.getByTestId("past-ben:p8"));
    await settle();
    expect(screen.getByText("Your coach")).toBeTruthy();
    expect(screen.queryByText(/^Coach (Priya|Daniel)/)).toBeNull();
  });

  it("a past lesson says what it cost; a cost that can't be read is not a free lesson", async () => {
    mockDb.answers.fetchLessonInvoice = () => ({ data: [{ amount: "40.00", referral_discount: 0, invoices: { billing_month: "2026-11" }, credit_notes: [], package_applications: [] }], error: null });
    mockParams.now = { seg: "past" };
    await open(Lessons);
    fireEvent.press(screen.getByTestId("past-ben:p8"));
    await settle();
    expect(screen.getByText("S$40.00, on November's invoice")).toBeTruthy();
    screen.unmount();
    mockDb.answers.fetchLessonInvoice = () => ({ data: [{ amount: "40.00", referral_discount: "15.00", invoices: { billing_month: "2026-11" }, credit_notes: [], package_applications: [] }], error: null });
    await open(Lessons);
    fireEvent.press(screen.getByTestId("past-ben:p8"));
    await settle();
    expect(screen.getByText("S$25.00 after S$15.00 referral discount, on November's invoice")).toBeTruthy();
    screen.unmount();
    mockDb.fail.add("fetchLessonPackage");
    await open(Lessons);
    fireEvent.press(screen.getByTestId("past-ben:p8"));
    await settle();
    expect(screen.getByText("Could not be loaded")).toBeTruthy();
    expect(screen.queryByText("No charge")).toBeNull();
  });

  it("a lesson paid by a package before packages were counted at marking still names the package", async () => {
    const used = (reversed_at: string | null) => ({ reversed_at, parent_packages: { student_id: "ben" } });
    const line = { amount: "40.00", referral_discount: 0, invoices: { billing_month: "2026-11" }, credit_notes: [] };
    mockDb.answers.fetchLessonInvoice = () => ({ data: [{ ...line, package_applications: [used(null)] }], error: null });
    mockParams.now = { seg: "past" };
    await open(Lessons);
    fireEvent.press(screen.getByTestId("past-ben:p8"));
    await settle();
    expect(screen.getByText("1 lesson from Ben's package")).toBeTruthy();
    screen.unmount();
    mockDb.answers.fetchLessonInvoice = () => ({ data: [{ ...line, package_applications: [used("2026-12-01T09:00:00+08:00")] }], error: null });
    await open(Lessons);
    fireEvent.press(screen.getByTestId("past-ben:p8"));
    await settle();
    expect(screen.getByText("S$40.00, on November's invoice")).toBeTruthy();
  });

  it("an old lesson given back to its package never reads as money charged", async () => {
    mockDb.rows.past.find((l) => l.id === "p8")!.attendance[0].status = "absent";
    mockDb.answers.fetchLessonInvoice = () => ({
      data: [{ amount: "40.00", referral_discount: 0, invoices: { billing_month: "2026-11" }, credit_notes: [], package_applications: [{ reversed_at: "2026-12-01T09:00:00+08:00", parent_packages: { student_id: "ben" } }] }],
      error: null,
    });
    mockParams.now = { seg: "past" };
    await open(Lessons);
    fireEvent.press(screen.getByTestId("past-ben:p8"));
    await settle();
    expect(screen.getByText("1 lesson given back to Ben's package")).toBeTruthy();
  });

  it("a child who has left the family no longer hides everyone's lessons", async () => {
    mockParams.now = { who: "ben" };
    await open(Lessons);
    expect(screen.getAllByTestId(/^next-ben:/).length).toBeGreaterThan(0);
    mockDb.rows.parent.parent_students.pop();
    await act(async () => mockFocus());
    expect(screen.getAllByTestId(/^next-ava:/).length).toBeGreaterThan(0);
  });

  it("a charged lesson with no bill never claims to be on one from a month that is over", async () => {
    mockParams.now = { seg: "past" };
    await open(Lessons);
    fireEvent.press(screen.getByTestId("past-ben:p8"));
    await settle();
    expect(screen.getByText("Not on an invoice")).toBeTruthy();
    press("Close");
    fireEvent.press(screen.getByTestId("past-ben:p2"));
    await settle();
    expect(screen.getByText("On December's invoice")).toBeTruthy();
  });

  it("a miss that costs money says whose invoice it is on; any other miss is free", async () => {
    mockDb.rows.past.find((l) => l.id === "p2")!.attendance[0].status = "absent" as never;
    mockParams.now = { seg: "past" };
    for (const [reason, shown] of [["charged_adhoc", "On December's invoice"], ["notice_in_time", "No charge"]]) {
      mockDb.answers.fetchMissDecision = () => ({ data: [{ reason }], error: null });
      await open(Lessons);
      fireEvent.press(screen.getByTestId("past-ben:p2"));
      await settle();
      expect(screen.getByText(shown)).toBeTruthy();
      screen.unmount();
    }
    mockDb.fail.add("fetchMissDecision");
    await open(Lessons);
    fireEvent.press(screen.getByTestId("past-ben:p2"));
    await settle();
    expect(screen.getByText("Could not be loaded")).toBeTruthy();
  });

  it("a corrected lesson says what was billed and what was given back", async () => {
    mockDb.answers.fetchLessonInvoice = () => ({ data: [{ amount: 40, referral_discount: 0, invoices: { billing_month: "2026-11" }, credit_notes: [{ amount: 15, status: "reversed" }, { amount: 40, status: "available" }], package_applications: [] }], error: null });
    mockParams.now = { seg: "past" };
    await open(Lessons);
    fireEvent.press(screen.getByTestId("past-ben:p8"));
    await settle();
    expect(screen.getByText("S$40.00, on November's invoice. S$40.00 given back as credit")).toBeTruthy();
  });

  it("Contact reaches the school's own number, and is left out when there is none", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    await open(Lessons);
    fireEvent.press(screen.getByTestId("next-ava:stroke:2026-12-26"));
    press("Contact the school");
    press("WhatsApp");
    press("Call");
    expect(openURL.mock.calls.map((c) => c[0])).toEqual(["https://wa.me/6561234567", "tel:+6561234567"]);
    screen.unmount();
    mockDb.rows.schools[0].tenants!.contact_phone = null;
    await open(Lessons);
    fireEvent.press(screen.getByTestId("next-ava:stroke:2026-12-26"));
    expect(screen.queryByText("Contact the school")).toBeNull();
  });
});

describe("a child's page and Account", () => {
  it("their class, lessons left, skills and only their lessons", async () => {
    mockParams.now = { id: "ava" };
    await open(ChildPage);
    expect(screen.getByText("Saturdays, 9:00 AM to 9:45 AM")).toBeTruthy();
    expect(screen.getByText("3 of 5 skills done")).toBeTruthy();
    expect(screen.queryByText(/Ben/)).toBeNull();
    press("Edit");
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/(parent)/home/edit-child", params: { id: "ava" } });
  });

  it("See all asks afresh every time, so Lessons goes back to this child", async () => {
    mockParams.now = { id: "ava" };
    await open(ChildPage);
    fireEvent.press(screen.getAllByRole("button", { name: "See all" })[0]);
    fireEvent.press(screen.getAllByRole("button", { name: "See all" })[0]);
    const asked = mockPush.mock.calls.map((c) => c[0].params.at);
    expect(new Set(asked).size).toBe(2);
  });

  it("a level with no skills and no note is still shown", async () => {
    mockParams.now = { id: "ava" };
    mockDb.rows.parent.parent_students[0].students!.tenant_levels = { label: "Dolphin", note: null, tenant_level_skills: [] };
    await open(ChildPage);
    expect(screen.getByText("Dolphin")).toBeTruthy();
  });

  it("a child who isn't this parent's is not found", async () => {
    mockParams.now = { id: "someone-else" };
    await open(ChildPage);
    expect(screen.getByText("This child could not be found")).toBeTruthy();
  });

  it("Contact the school leaves out a school the family has left", async () => {
    mockDb.rows.schools.push({ ...mockDb.rows.schools[0], tenant_id: "old", is_active: false, tenants: { ...mockDb.rows.schools[0].tenants!, display_name: "Harbour Swim" } });
    mockDb.rows.invoices[2].tenant_id = "old";
    await open(Account);
    press(/^Contact the school/);
    await settle();
    expect(screen.getAllByText(/Splash Swim School/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Harbour Swim/)).toBeNull();
  });

  it("Help opens the parent guides, even when the page can't load", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    openURL.mockClear();
    mockDb.fail.add("fetchParent");
    await open(Account);
    press("Help");
    expect(openURL.mock.calls).toEqual([["https://docs.swimsync.sg/parent/"]]);
  });

  it("Sign out and Change password still work when the page can't load", async () => {
    mockDb.fail.add("fetchParent");
    await open(Account);
    expect(screen.getByText("This page could not be loaded")).toBeTruthy();
    fireEvent.press(screen.getByText("Change password"));
    expect(mockPush).toHaveBeenCalledWith("/(parent)/profile/change-password");
    expect(screen.getByText("Sign out")).toBeTruthy();
  });
});

describe("a school that discounts monthly invoices for a referral", () => {
  const discounting = (value: number | null) => {
    Object.assign(mockDb.rows.schools[0].tenants!, { referral_invoice_enabled: value !== null, referral_invoice_discount_type: value === null ? null : "amount", referral_invoice_discount_value: value });
  };

  it.each([
    [null, "You both get S$20.00 off a package", "It comes off your next package."],
    [15, "You both get S$20.00 off a package or S$15.00 off a monthly invoice", "It comes off your next package or monthly invoice."],
  ])("Invite a friend says what both families get: %s", async (value, get, next) => {
    discounting(value);
    mockDb.rows.rewards = [{ tenant_id: SCHOOL, expires_at: null }];
    await open(Payments);
    press("Invite a friend");
    await settle();
    expect(screen.getAllByText(get).length).toBeGreaterThan(0);
    expect(screen.getByText(new RegExp(next.replace(".", "\\.")))).toBeTruthy();
  });

  it("an invoice shows the discount between its lessons and what is left to pay", async () => {
    const [first] = mockDb.rows.invoices;
    Object.assign(first, { referral_discount: 15, net_amount: Number(first.gross_amount) - 15 });
    mockParams.now = { invoice: first.id };
    await open(Payments);
    await settle();
    expect(screen.getByText("Referral discount")).toBeTruthy();
    expect(screen.getByText("−S$15.00")).toBeTruthy();
  });
});

describe("lesson billing in date order", () => {
  const missed = { class_id: "stroke", session_date: "2026-12-26", cost: "adhoc", deadline: "2026-12-26T05:00:00+08:00", notice_hours: 4, told_in_time: null };
  const showLesson = async () => {
    await open(Lessons);
    fireEvent.press(screen.getByTestId("next-ava:stroke:2026-12-26"));
    await settle();
  };
  type Request = { student: string; class: string; day: string };
  const requested = () => sent("fetchFamilyEstimates").at(-1)![1] as Request[];
  beforeEach(() => {
    jest.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-23T10:00:00+08:00"));
    mockDb.answers.fetchLessonBilling = () => ({ data: true, error: null });
    mockDb.answers.fetchFutureHolidays = () => ({ data: [], count: 0, error: null });
    mockDb.answers.fetchFamilyEstimates = () => ({
      data: requested().map((q) => ({ student_id: q.student, class_id: q.class, day: q.day, price: 39, credit_id: null })).reverse(), error: null,
    });
    mockDb.answers.fetchMissCosts = () => ({ data: [missed], error: null });
    mockDb.rows.terms = [{ tenant_id: SCHOOL, enabled: true, notice_hours: 4 }];
  });

  it("asks once for siblings, excludes notices, trials and cancellations and shows the server price and app deadline", async () => {
    mockDb.rows.notices = [{ id: "n", student_id: "ben", class_id: "fins", session_date: "2026-12-31", source: "parent" }];
    mockDb.rows.trials.push({ student_id: "ava", session_date: "2027-01-02", classes: mockDb.rows.parent.parent_students[0].students!.student_class_enrolments[0].classes! });
    await showLesson();
    const requests = sent("fetchFamilyEstimates");
    expect(requests).toHaveLength(2);
    expect(requests).toContainEqual([SCHOOL, [{ student: "ben", class: "fins", day: "2026-12-31" }]]);
    const attending = requests.find((r) => (r[1] as Request[]).length > 1)!;
    expect(attending[0]).toBe(SCHOOL);
    expect(attending[1]).toContainEqual({ student: "ben", class: "fins", day: "2027-01-07" });
    expect(attending[1]).toContainEqual({ student: "ava", class: "stroke", day: "2026-12-26" });
    expect((attending[1] as Request[]).some((q) => ["2026-12-24", "2026-12-31", "2027-01-02"].includes(q.day))).toBe(false);
    expect(screen.getByText("S$39.00, on December's invoice")).toBeTruthy();
    expect(screen.getByText(/in the app by Sat 26 Dec, 5:00 AM.*S\$39.00/)).toBeTruthy();
  });

  it("a late notice uses the S$35 lesson-date rate instead of today's S$45 and never guesses on failure", async () => {
    mockDb.rows.notices = [{ id: "n", student_id: "ava", class_id: "stroke", session_date: "2026-12-26", source: "parent" }];
    mockDb.answers.fetchMissCosts = () => ({ data: [{ ...missed, told_in_time: false }], error: null });
    mockDb.answers.fetchFamilyEstimates = () => ({
      data: requested().map((q) => ({ student_id: q.student, class_id: q.class, day: q.day, price: 35, credit_id: null })), error: null,
    });
    await showLesson();
    expect(screen.getByText(/Past the .*deadline.*S\$35.00/)).toBeTruthy();
    expect(screen.queryByText(/S\$45.00/)).toBeNull();
    mockDb.fail.add("fetchFamilyEstimates");
    await act(async () => mockFocus());
    expect(screen.getByText(/individual price unavailable/)).toBeTruthy();
    expect(screen.queryByText(/S\$(35|45).00/)).toBeNull();
  });

  it("excludes a child's future holiday while keeping a sibling in that session", async () => {
    const [ava, ben] = mockDb.rows.parent.parent_students;
    ben.students!.student_class_enrolments = ava.students!.student_class_enrolments;
    mockDb.rows.sessions = [{ ...mockDb.rows.sessions[0], class_id: "stroke", session_date: "2026-12-26", cancelled_at: null }];
    mockDb.answers.fetchFutureHolidays = () => ({
      data: [{ student_id: "ava", class_id: "stroke", session_date: "2026-12-26" }], count: 1, error: null,
    });
    await open(Lessons);
    expect(screen.queryByTestId("next-ava:stroke:2026-12-26")).toBeNull();
    expect(screen.getByTestId("next-ben:stroke:2026-12-26")).toBeTruthy();
    expect(requested()).not.toContainEqual({ student: "ava", class: "stroke", day: "2026-12-26" });
    expect(requested()).toContainEqual({ student: "ben", class: "stroke", day: "2026-12-26" });
  });

  it("does not report a failed read while the absence sheet is still checking", async () => {
    mockDb.answers.fetchMissCosts = () => new Promise<Answer>(() => {});
    await open(Home);
    press("Can't make it");
    await settle();
    expect(screen.getAllByText("Checking the cost…")).toHaveLength(4);
    expect(screen.queryByText(/could not be loaded/i)).toBeNull();
  });

  it("keeps the running class visible until the school actually cancels it", async () => {
    mockDb.rows.holidays.push({ tenant_id: SCHOOL, holiday_date: "2027-01-02" });
    await open(Lessons);
    expect(screen.getByTestId("next-ava:stroke:2027-01-02")).toBeTruthy();
    expect(requested()).toContainEqual({ student: "ava", class: "stroke", day: "2027-01-02" });
  });

  it("keeps explicit trial bookings visible with a holiday warning if the mode fails", async () => {
    const classes = mockDb.rows.parent.parent_students[0].students!.student_class_enrolments[0].classes!;
    mockDb.rows.trials.push({ student_id: "cara", session_date: "2027-01-02", classes });
    mockDb.rows.holidays.push({ tenant_id: SCHOOL, holiday_date: "2027-01-02" });
    mockDb.fail.add("fetchLessonBilling");
    await open(Lessons);
    expect(screen.getByTestId("next-cara:stroke:2027-01-02")).toBeTruthy();
    expect(screen.getByText("Holiday lessons could not be checked")).toBeTruthy();
  });

  it("warns about missing holiday classes if the billing mode is unknown", async () => {
    mockDb.rows.holidays.push({ tenant_id: SCHOOL, holiday_date: "2027-01-02" });
    mockDb.fail.add("fetchLessonBilling");
    await open(Lessons);
    expect(screen.queryByTestId("next-ava:stroke:2027-01-02")).toBeNull();
    expect(screen.getByText("Holiday lessons could not be checked")).toBeTruthy();
    expect(sent("fetchFamilyEstimates")).toEqual([]);
  });

  it("warns and withholds uncertain holiday classes if cancellations are incomplete", async () => {
    mockDb.rows.holidays.push({ tenant_id: SCHOOL, holiday_date: "2027-01-02" });
    mockDb.answers.fetchFutureHolidays = () => ({ data: [], count: 1, error: null });
    await open(Lessons);
    expect(screen.queryByTestId("next-ava:stroke:2027-01-02")).toBeNull();
    expect(screen.getByText("Holiday lessons could not be checked")).toBeTruthy();
    expect(screen.getByTestId("next-ava:stroke:2026-12-26")).toBeTruthy();
    expect(sent("fetchFamilyEstimates")).toEqual([]);
  });

  it("a truncated holiday list makes the estimate unavailable without guessing the lesson is free", async () => {
    mockDb.answers.fetchFutureHolidays = () => ({ data: [], count: 1, error: null });
    await showLesson();
    expect(screen.getByText("Cost unavailable")).toBeTruthy();
    expect(screen.queryByText("No charge")).toBeNull();
    expect(sent("fetchFamilyEstimates")).toEqual([]);
  });

  it("a failed reload removes the old attendance price and free forecast", async () => {
    mockDb.answers.fetchMissCosts = () => ({ data: [{ ...missed, cost: "free" }], error: null });
    await showLesson();
    expect(screen.getByText("Free to miss")).toBeTruthy();
    mockDb.fail.add("fetchSessions");
    await act(async () => mockFocus());
    expect(screen.queryByText("Free to miss")).toBeNull();
    expect(screen.queryByText(/S\$39.00/)).toBeNull();
    expect(screen.getAllByText(/could not be loaded/i).length).toBeGreaterThan(0);
  });

  it("a duplicate miss answer cannot mask a missing lesson", async () => {
    mockDb.answers.fetchMissCosts = () => ({ data: Array(4).fill({ ...missed, cost: "free" }), error: null });
    await open(Home);
    press("Can't make it");
    await settle();
    expect(screen.getAllByText("The cost could not be loaded")).toHaveLength(4);
    expect(screen.queryByText(/free to miss/i)).toBeNull();
  });

  it("unavailable estimates never fall back to a local draw", async () => {
    mockDb.fail.add("fetchFamilyEstimates");
    await showLesson();
    expect(screen.getByText("Cost unavailable")).toBeTruthy();
    expect(screen.queryByText(/1 lesson from/)).toBeNull();
  });

  it("a failed billing switch read never implies free lessons or falls back to local allocation", async () => {
    mockDb.fail.add("fetchLessonBilling");
    await showLesson();
    expect(screen.getByText("Cost unavailable")).toBeTruthy();
    expect(screen.getByText(/Could not be loaded/)).toBeTruthy();
    expect(sent("fetchFamilyEstimates")).toEqual([]);
    expect(sent("fetchMissCosts")).toEqual([]);
  });

  it("an open lesson updates when the exact notice deadline passes", async () => {
    jest.useFakeTimers({ now: Date.parse(missed.deadline) });
    try {
      await showLesson();
      expect(screen.getByText(/in the app by Sat 26 Dec/)).toBeTruthy();
      act(() => { jest.advanceTimersByTime(1); });
      expect(screen.getByText(/Past the .*deadline.*S\$39.00/)).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it("reads the actual waiver even when the mark still says Present", async () => {
    mockDb.answers.fetchLessonFunding = () => ({ data: "waived", error: null });
    mockParams.now = { seg: "past" };
    await open(Lessons);
    fireEvent.press(screen.getByTestId("past-ben:p2"));
    await settle();
    expect(sent("fetchLessonFunding")).toEqual([["ben", "p2"]]);
    expect(screen.getByText("Charge waived")).toBeTruthy();
    mockDb.fail.add("fetchLessonFunding");
    await act(async () => mockFocus());
    expect(screen.getByText("Could not be loaded")).toBeTruthy();
    expect(screen.queryByText("Charge waived")).toBeNull();
  });

  it("keeps the billed amount and the net credit for an attended waiver", async () => {
    mockDb.answers.fetchLessonFunding = () => ({ data: "invoiced", error: null });
    mockDb.answers.fetchLessonInvoice = () => ({ data: [{
      amount: 40, referral_discount: 15, invoices: { billing_month: "2026-11" }, package_applications: [],
      credit_notes: [{ amount: 40, status: "reversed" }, { amount: 25, status: "issued" }],
    }], error: null });
    mockParams.now = { seg: "past" };
    await open(Lessons);
    fireEvent.press(screen.getByTestId("past-ben:p8"));
    await settle();
    expect(sent("fetchLessonFunding")).toEqual([["ben", "p8"]]);
    expect(screen.getByText("S$25.00 after S$15.00 referral discount, on November's invoice. S$25.00 given back as credit")).toBeTruthy();
  });

  it("incomplete invoice details cannot turn an unknown referral discount into a full charge", async () => {
    mockDb.answers.fetchLessonFunding = () => ({ data: "invoiced", error: null });
    mockDb.answers.fetchLessonInvoice = () => ({ data: [{
      amount: 40, referral_discount: null, invoices: { billing_month: "2026-11" }, package_applications: [], credit_notes: [],
    }], error: null });
    mockParams.now = { seg: "past" };
    await open(Lessons);
    fireEvent.press(screen.getByTestId("past-ben:p8"));
    await settle();
    expect(screen.getByText("Could not be loaded")).toBeTruthy();
  });

  it("shows the individual price, how to stop and a credit without a fictitious change of mark", async () => {
    mockDb.rows.parent.parent_tenant_balances = [{ tenant_id: SCHOOL, credit_balance: 40 }];
    mockDb.rows.credits = [{
      id: "c1", tenant_id: SCHOOL, reference_number: "CN-1", amount: 40, status: "issued", original_status: "present", corrected_status: "present",
      student_id: "ben", student_name: "Ben Tan", invoice_id: "inv-oct", applied_to_invoice_id: null, invoice_items: { session_date: "2026-10-15" }, credit_applications: [],
    }];
    mockDb.rows.balances[0].live_lessons_remaining = 0;
    await open(Payments);
    expect(screen.getByText(/Ben’s lesson on Thu 15 Oct was credited/)).toBeTruthy();
    expect(screen.getByText(/place stays reserved/i)).toBeTruthy();
    fireEvent.press(screen.getByText("10 lessons, S$350.00"));
    press("Ava");
    expect(screen.getAllByText(/contact the school to stop/i).length).toBeGreaterThan(1);
    expect(screen.getAllByText(/missed lesson may use a package credit/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Stroke School.*S\$45.00 per lesson/)).toBeTruthy();
  });
});

describe("a school that charges for a miss without notice", () => {
  const cost = (session_date: string, over: object = {}) => ({
    class_id: "stroke", session_date, cost: "adhoc", deadline: "2099-01-01T05:00:00+08:00", notice_hours: 4, told_in_time: null, ...over,
  });
  const PASSED = { deadline: "2020-01-01T05:00:00+08:00" };
  const charging = (...costs: object[]) => {
    mockDb.rows.terms = [
      { tenant_id: SCHOOL, enabled: true, notice_hours: 4 },
      { tenant_id: SCHOOL, enabled: false, notice_hours: 24 },
    ];
    mockDb.answers.fetchMissCosts = () => ({ data: costs, error: null });
  };
  const told = { id: "n-26", student_id: "ava", class_id: "stroke", session_date: "2026-12-26", source: "parent" };
  const openSheet = async () => {
    await open(Home);
    press("Can't make it");
    await settle();
  };

  it("each lesson says until when it is free, and a late one is read back before it is sent", async () => {
    charging(cost("2026-12-26", PASSED), cost("2027-01-02"), cost("2027-01-09", { cost: "free" }), cost("2027-01-16", { ...PASSED, cost: "package" }));
    await openSheet();
    expect(sent("fetchMissCosts")).toEqual([["ava", ["stroke", "stroke", "stroke", "stroke"], ["2026-12-26", "2027-01-02", "2027-01-09", "2027-01-16"]]]);
    expect(screen.getByText("Too late to miss for free. You pay for the lesson")).toBeTruthy();
    expect(screen.getByText("Free if you tell the school by Thu 1 Jan, 5:00 AM")).toBeTruthy();
    expect(screen.getByText("Free to miss")).toBeTruthy();
    expect(screen.getByText("Too late to miss for free. It uses 1 package lesson")).toBeTruthy();
    expect(screen.getByText(/Tell the school at least 4 hours before a lesson, or you pay for it\./)).toBeTruthy();
    expect(screen.queryByText(/Missed lessons aren't charged|package lesson isn't used/)).toBeNull();
    press("Tell the school, 1 lesson");
    expect(screen.getByText("Sat 26 Dec, 9:00 AM. Too late to miss for free. You pay for the lesson")).toBeTruthy();
    expect(sent("recordAbsence")).toEqual([]);
  });

  it("when every lesson is free to miss, nothing says you pay", async () => {
    charging(...["2026-12-26", "2027-01-02", "2027-01-09", "2027-01-16"].map((d) => cost(d, { cost: "free" })));
    await openSheet();
    expect(screen.getByText(/These lessons are free to miss\./)).toBeTruthy();
    expect(screen.queryByText(/you pay/i)).toBeNull();
  });

  it("a cost that can't be read is never shown as free", async () => {
    charging();
    mockDb.fail.add("fetchMissCosts");
    await openSheet();
    expect(screen.getAllByText("The cost could not be loaded")).toHaveLength(4);
    expect(screen.queryByText(/free to miss|aren't charged/i)).toBeNull();
    press("Tell the school, 1 lesson");
    expect(screen.getByText("Tell the school at least 4 hours before a lesson, or you pay for it.")).toBeTruthy();
  });

  it("taking a notice back from the list warns first", async () => {
    mockDb.rows.notices = [{ ...told, id: "n-9", session_date: "2027-01-09" }];
    charging(cost("2026-12-26"), cost("2027-01-02"), cost("2027-01-09", { told_in_time: true }), cost("2027-01-16"));
    await openSheet();
    fireEvent.press(screen.getByRole("checkbox", { name: /^Sat 26 Dec/ }));
    fireEvent.press(screen.getByRole("checkbox", { name: /^Sat 9 Jan/ }));
    press("Save");
    expect(screen.getByText("Is Ava coming after all?")).toBeTruthy();
    expect(screen.getByText("If Ava then misses it, you pay for it.")).toBeTruthy();
    expect(sent("withdrawAbsence")).toEqual([]);
    press("Yes, save");
    await settle();
    expect(sent("withdrawAbsence")).toEqual([["n-9"]]);
  });

  it("taking it back from Home shows the same warning before anything is saved", async () => {
    mockDb.rows.notices = [told];
    charging(cost("2026-12-26", { told_in_time: true }));
    await open(Home);
    press("Ava can come after all");
    await settle();
    expect(sent("withdrawAbsence")).toEqual([]);
    expect(screen.getByText("The school was told in time, so it's free")).toBeTruthy();
    expect(screen.getByText("If Ava then misses it, you pay for it.")).toBeTruthy();
    press("Ava can come");
    await settle();
    expect(sent("withdrawAbsence")).toEqual([["n-26"]]);
  });

  it.each([["on", false], ["switched off since", true]])("a lesson that has started still says what a late message costs, charging %s", async (_now, off) => {
    const enrolled = mockDb.rows.parent.parent_students[0].students!.student_class_enrolments[0];
    enrolled.classes = { ...enrolled.classes!, day_of_week: "wednesday", start_time: "09:30:00", end_time: "10:30:00" };
    mockDb.rows.notices = [{ ...told, session_date: "2026-12-23" }];
    charging(cost("2026-12-23", { ...PASSED, told_in_time: false }));
    if (off) mockDb.rows.terms!.unshift({ tenant_id: SCHOOL, enabled: false, notice_hours: 4 });
    await open(Lessons);
    fireEvent.press(screen.getByTestId("next-ava:stroke:2026-12-23"));
    await settle();
    expect(screen.getByText("The school was told too late. You pay for the lesson")).toBeTruthy();
    expect(screen.queryByText("No charge")).toBeNull();
    expect(screen.queryByText(/coming after all/)).toBeNull();
  });

  it("an open lesson shows the new cost once the page has read the school's rule again", async () => {
    charging(cost("2026-12-26"));
    await open(Lessons);
    fireEvent.press(screen.getByTestId("next-ava:stroke:2026-12-26"));
    await settle();
    expect(screen.getByText(/^Free if you tell the school by/)).toBeTruthy();
    charging(cost("2026-12-26", { cost: "free" }));
    await act(async () => mockFocus());
    await settle();
    expect(screen.getByText("Free to miss")).toBeTruthy();
  });

  it("Payments states the rule, and a school that has turned it off charges nothing", async () => {
    charging();
    await open(Payments);
    expect(screen.getByText("Free if you tell the school 4 hours before")).toBeTruthy();
    screen.unmount();
    mockDb.rows.terms!.reverse();
    await open(Payments);
    expect(screen.queryByText(/Free if you tell/)).toBeNull();
  });

  it("a rule that can't be read keeps every page open and never says a miss is free", async () => {
    charging(cost("2026-12-26"));
    mockDb.fail.add("fetchChargeTerms");
    await open(Payments);
    expect(screen.getByText("Ben, 4 lessons in November")).toBeTruthy();
    expect(screen.getByText("Could not be loaded")).toBeTruthy();
    screen.unmount();
    mockDb.fail.add("fetchMissCosts");
    await openSheet();
    expect(screen.getByText(/The rule for missed lessons could not be loaded\./)).toBeTruthy();
    expect(screen.queryByText(/free to miss|aren't charged/i)).toBeNull();
  });

  it("an answer that leaves a lesson out is not taken as free", async () => {
    charging(cost("2026-12-26", { cost: "free", deadline: null, notice_hours: null }));
    mockDb.fail.add("fetchChargeTerms");
    await openSheet();
    expect(screen.getAllByText("The cost could not be loaded")).toHaveLength(4);
    expect(screen.queryByText(/aren't charged/)).toBeNull();
  });

  it("without the rule, the notice asked for is long enough for every lesson", async () => {
    charging(cost("2026-12-26"), cost("2027-01-02", { notice_hours: 24 }), cost("2027-01-09"), cost("2027-01-16"));
    mockDb.fail.add("fetchChargeTerms");
    await openSheet();
    expect(screen.getByText(/Tell the school at least 24 hours before a lesson, or you pay for it\./)).toBeTruthy();
  });

  it.each([["on", cost("2026-12-26"), /^Free if you tell the school by/], ["off", cost("2026-12-26", { cost: "free", deadline: null, notice_hours: null }), /^No charge/]])("a lesson still shows what a miss costs when only the rule can't be read, charging %s", async (_now, row, said) => {
    charging(row);
    mockDb.fail.add("fetchChargeTerms");
    await open(Lessons);
    fireEvent.press(screen.getByTestId("next-ava:stroke:2026-12-26"));
    await settle();
    expect(screen.queryByText(/could not be loaded/i)).toBeNull();
    if (_now === "on") expect(screen.getByText(said)).toBeTruthy();
    else expect(screen.queryByText("If missed")).toBeNull();
  });

  it("a charged miss is counted and named on the invoice", async () => {
    mockDb.rows.invoices[0].invoice_items[0].attendance_status = "absent" as never;
    const lines = mockDb.rows.invoices[0].invoice_items.length;
    mockParams.now = { invoice: mockDb.rows.invoices[0].id };
    await open(Payments);
    expect(screen.getByText(/Missed without notice/)).toBeTruthy();
    expect(screen.getAllByText(new RegExp(`\\b${lines} lessons?\\b`)).length).toBeGreaterThan(0);
  });
});
