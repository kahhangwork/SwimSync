import React from "react";
import { Linking } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null, Feather: () => null }));
const mockPush = jest.fn();
let mockFocus: () => void = () => undefined;
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    router: { push: (...a: unknown[]) => mockPush(...a), replace: jest.fn() },
    useFocusEffect: (cb: () => void) =>
      useEffect(() => {
        mockFocus = cb;
        cb();
      }, [cb]),
  };
});
jest.mock("@/components/ReleaseVersion", () => ({
  ReleaseVersion: () => {
    const { Text } = jest.requireActual("react-native");
    return <Text>release version</Text>;
  },
}));
jest.mock("@/components/Toast", () => () => null);
jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: the Me screen test reached the real supabase client");
});
const mockConfirm = jest.fn();
jest.mock("@/lib/confirm", () => ({ confirmAction: (...a: unknown[]) => mockConfirm(...a), showNotice: jest.fn() }));
const mockStore = {
  session: { id: "p1", fullName: "Daniel Lim", email: "daniel@swimsync.test" },
  clearSession: jest.fn(),
  showToast: jest.fn(),
};
jest.mock("@/store/useAppStore", () => ({ useAppStore: (sel: (s: unknown) => unknown) => sel(mockStore) }));

const mock = {
  role: "coach",
  mayBill: false,
  uen: "202312345K" as string | null,
  payouts: { data: [] as unknown[] | null, error: null as unknown },
  items: [] as unknown[],
  itemError: null as unknown,
  wait: null as Promise<void> | null,
  schoolError: null as unknown,
};
jest.mock("./dao/coachSettings.repo", () => ({
  fetchCoach: async () => ({ data: { id: "c1", tenant_id: "t1" } }),
  fetchTenantPaynow: async () => (mock.schoolError ? { data: null, error: mock.schoolError } : { error: null, data: { display_name: "Splash Swim School", paynow_uen: mock.uen, paynow_mobile: null } }),
  fetchProfileRole: async () => ({ data: { role: mock.role } }),
  fetchCanEditBilling: async () => ({ data: mock.mayBill }),
}));
const mockSignOut = jest.fn(async () => undefined);
jest.mock("./dao/coachSettings.auth", () => ({ signOut: () => mockSignOut() }));
jest.mock("./dao/coachPay.repo", () => ({
  fetchMyPayouts: async () => mock.payouts,
  fetchPayoutItems: async () => {
    await mock.wait;
    return { data: mock.itemError ? null : mock.items, error: mock.itemError };
  },
}));

import MeScreen from "@/app/(coach)/settings/index";

const item = (amount: number, extra: object = {}) => ({
  payout_id: "nov", class_title: "Stroke School", session_date: "2026-11-04", amount, is_adjustment: false, original_period: null, ...extra,
});

beforeEach(() => {
  mockPush.mockClear();
  mockConfirm.mockClear();
  mockSignOut.mockClear();
  Object.assign(mock, { role: "coach", mayBill: false, uen: "202312345K", payouts: { data: [], error: null }, items: [], itemError: null, wait: null, schoolError: null });
});

afterEach(() => jest.restoreAllMocks());

async function open() {
  render(<MeScreen />);
  await screen.findByText("Splash Swim School");
}

describe("Me", () => {
  it("a coach with no pay and no school to run sees their name, school and account only", async () => {
    await open();
    expect(screen.getByText("Daniel Lim")).toBeTruthy();
    expect(screen.queryByText("My pay")).toBeNull();
    expect(screen.queryByText("Your school")).toBeNull();
    expect(screen.queryByText("PayNow")).toBeNull();
    expect(screen.getByText("release version")).toBeTruthy();
    fireEvent.press(screen.getByText("Change password"));
    expect(mockPush).toHaveBeenCalledWith("/(coach)/settings/change-password");
  });

  it("each month: lessons, amount and Paid or Draft; opening one shows what it is made of", async () => {
    mock.payouts = {
      data: [
        { id: "nov", period_month: "2026-11", gross_amount: "70.00", status: "draft" },
        { id: "oct", period_month: "2026-10", gross_amount: "1100.00", status: "paid" },
      ],
      error: null,
    };
    mock.items = [item(40), item(40), item(-10, { is_adjustment: true, original_period: "2026-10" })];
    await open();
    await screen.findByText("My pay");
    expect(screen.getByText("November 2026")).toBeTruthy();
    expect(screen.getByText("2 lessons")).toBeTruthy();
    expect(screen.getByText("S$1,100.00")).toBeTruthy();
    expect([screen.getByText("Draft"), screen.getByText("Paid")]).toHaveLength(2);
    fireEvent.press(screen.getByText("November 2026"));
    expect(screen.getByText("Draft. May still change until it's paid.")).toBeTruthy();
    expect(screen.getByText("2 lessons at S$40.00")).toBeTruthy();
    expect(screen.getByText("S$80.00")).toBeTruthy();
    expect(screen.getByText("Change for October 2026")).toBeTruthy();
    expect(screen.getAllByText("S$70.00")).toHaveLength(2);
  });

  it("lessons paid at different amounts show no single amount", async () => {
    mock.payouts = { data: [{ id: "nov", period_month: "2026-11", gross_amount: "90.00", status: "paid" }], error: null };
    mock.items = [item(40), item(50)];
    await open();
    fireEvent.press(await screen.findByText("November 2026"));
    expect(screen.getAllByText("2 lessons")).toHaveLength(2);
    expect(screen.queryByText(/ at S\$/)).toBeNull();
  });

  it("pay that can't be loaded says so, never an empty list", async () => {
    mock.payouts = { data: null, error: { message: "offline" } };
    await open();
    expect(await screen.findByText(/Your pay could not be loaded/)).toBeTruthy();
  });

  it("a new total never shows beside the old lessons", async () => {
    mock.payouts = { data: [{ id: "nov", period_month: "2026-11", gross_amount: "40.00", status: "draft" }], error: null };
    mock.items = [item(40)];
    const view = render(<MeScreen />);
    await screen.findByText("S$40.00");
    mock.payouts = { data: [{ id: "nov", period_month: "2026-11", gross_amount: "80.00", status: "draft" }], error: null };
    let release = () => {};
    mock.wait = new Promise<void>((done) => { release = done; });
    mock.items = [item(40), item(40)];
    await act(async () => mockFocus());
    expect(screen.getByText("S$40.00")).toBeTruthy();
    fireEvent.press(screen.getByText("November 2026"));
    await act(async () => release());
    expect(screen.getAllByText("S$80.00")).toHaveLength(3);
    expect(screen.getByText("2 lessons")).toBeTruthy();
    expect(screen.queryByText("S$40.00")).toBeNull();
    view.unmount();
  });

  it("payment details that can't be read are not called missing", async () => {
    Object.assign(mock, { mayBill: true, schoolError: { message: "offline" } });
    render(<MeScreen />);
    await screen.findByText("Could not be loaded");
    expect(screen.queryByText("No PayNow ID set yet")).toBeNull();
    fireEvent.press(screen.getByText("PayNow"));
    expect(screen.getByText("The payment details could not be loaded. Open this page again to retry.")).toBeTruthy();
  });

  it("a total whose lessons can't be loaded says so beside it", async () => {
    mock.payouts = { data: [{ id: "nov", period_month: "2026-11", gross_amount: "90.00", status: "paid" }], error: null };
    mock.itemError = { message: "offline" };
    await open();
    fireEvent.press(await screen.findByText("November 2026"));
    expect(screen.getByText(/The lessons behind this total could not be loaded/)).toBeTruthy();
  });

  it("a coach who runs the school gets the admin panel and PayNow", async () => {
    mock.role = "tenant_admin";
    mock.mayBill = true;
    await open();
    await screen.findByText("Your school");
    expect(screen.getByText("Admin panel")).toBeTruthy();
    expect(screen.getByText("Your PayNow ID is set")).toBeTruthy();
    fireEvent.press(screen.getByText("PayNow"));
    expect(screen.getByText("PayNow QR Code")).toBeTruthy();
    expect(screen.getByText("Your PayNow ID is set.")).toBeTruthy();
    expect(screen.queryByText(/Upload|Fallback/)).toBeNull();
  });

  it("someone who may edit billing but isn't an admin gets PayNow without the admin panel", async () => {
    mock.mayBill = true;
    await open();
    await screen.findByText("Your school");
    expect(screen.getByText("PayNow")).toBeTruthy();
    expect(screen.queryByText("Admin panel")).toBeNull();
  });

  it("with no PayNow ID the row says so before it is opened", async () => {
    Object.assign(mock, { role: "tenant_admin", mayBill: true, uen: null });
    await open();
    await waitFor(() => expect(screen.getByText("No PayNow ID set yet")).toBeTruthy());
    fireEvent.press(screen.getByText("PayNow"));
    expect(screen.getByText(/admin panel \(Settings → Invoices and PayNow\)/)).toBeTruthy();
    expect(screen.queryByText(/Upload|Fallback/)).toBeNull();
  });

  it("an admin who can't edit billing is told who can add the PayNow ID", async () => {
    Object.assign(mock, { role: "tenant_admin", mayBill: false, uen: null });
    await open();
    fireEvent.press(await screen.findByText("PayNow"));
    expect(screen.getByText(/^No PayNow ID set yet\. Ask an admin who can edit billing to add one/)).toBeTruthy();
    expect(screen.queryByText(/Add and check your/)).toBeNull();
  });

  it("Help opens the coach guides, and says so when it can't", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    await open();
    fireEvent.press(screen.getByText("Help"));
    expect(openURL.mock.calls).toEqual([["https://docs.swimchapter.com/coach/"]]);
    openURL.mockRejectedValue(new Error("no browser"));
    fireEvent.press(screen.getByText("Help"));
    await waitFor(() => expect(mockStore.showToast).toHaveBeenCalledWith("The guides could not be opened.", "error"));
  });

  it("Sign out asks first", async () => {
    await open();
    fireEvent.press(screen.getByText("Sign out"));
    expect(mockConfirm).toHaveBeenCalledWith("Sign Out", "Are you sure you want to sign out?", expect.any(Function), "Sign Out");
    expect(mockSignOut).not.toHaveBeenCalled();
    await mockConfirm.mock.calls[0][2]();
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });
});
