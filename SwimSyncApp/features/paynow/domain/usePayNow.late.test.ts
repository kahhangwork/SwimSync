import { act, renderHook, waitFor } from "@testing-library/react-native";
import { Platform } from "react-native";

const mockParams: { invoiceId?: string; packageId?: string } = {};
jest.mock("expo-router", () => ({ useLocalSearchParams: () => mockParams }));
jest.mock("@/lib/paynow", () => ({
  ...jest.requireActual("@/lib/paynow"),
  buildPayNowPayload: (p: { reference: string }) => p.reference,
}));
jest.mock("qrcode", () => ({ __esModule: true, default: { toDataURL: async (p: string) => `data:${p}` } }));
const mockAnswers: Record<string, (v: unknown) => void> = {};
jest.mock("../dao/paynow.repo", () => ({
  fetchPackageForPay: (id: string) => new Promise((r) => { mockAnswers[id] = r; }),
  fetchInvoiceForPay: (id: string) => new Promise((r) => { mockAnswers[id] = r; }),
}));
jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: usePayNow test reached the real supabase client");
});

import { usePayNow } from "./usePayNow";

const tenant = (uen: string | null) => ({ display_name: "Orca Swim", paynow_qr_url: null, paynow_uen: uen, paynow_mobile: null });
const invoice = (ref: string, amount: string, uen: string | null = "201912345A") => ({
  data: { net_amount: amount, billing_month: "2026-11", reference_number: ref, tenants: tenant(uen) },
});

beforeEach(() => {
  jest.replaceProperty(Platform, "OS", "web");
  delete mockParams.packageId;
  mockParams.invoiceId = "A";
});
afterEach(() => jest.restoreAllMocks());

describe("usePayNow: the QR, amount and reference belong to the payment on screen", () => {
  it("a late answer for the previous invoice is ignored", async () => {
    const { result, rerender } = renderHook(() => usePayNow());
    mockParams.invoiceId = "B";
    rerender({});
    await act(async () => mockAnswers.B(invoice("INV-B", "80.00")));
    await waitFor(() => expect(result.current.dynamicQr).toBe("data:INV-B"));
    await act(async () => mockAnswers.A(invoice("INV-A", "120.00")));
    expect(result.current.netAmount).toBe(80);
    expect(result.current.reference).toBe("INV-B");
    expect(result.current.dynamicQr).toBe("data:INV-B");
  });

  it("the previous invoice's QR is gone when the next business has no PayNow ID", async () => {
    const { result, rerender } = renderHook(() => usePayNow());
    await act(async () => mockAnswers.A(invoice("INV-A", "120.00")));
    await waitFor(() => expect(result.current.dynamicQr).toBe("data:INV-A"));
    mockParams.invoiceId = "B";
    rerender({});
    await act(async () => mockAnswers.B(invoice("INV-B", "80.00", null)));
    expect(result.current.loading).toBe(false);
    expect(result.current.netAmount).toBe(80);
    expect(result.current.dynamicQr).toBeNull();
    expect(result.current.unconfigured).toBe(true);
  });
});
