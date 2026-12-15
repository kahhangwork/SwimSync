import { renderHook, waitFor } from "@testing-library/react-native";
import { Platform } from "react-native";

const mockParams: { invoiceId?: string; coachId?: string; packageId?: string } = {};
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
}));
const mockBuild = jest.fn();
jest.mock("@/lib/paynow", () => ({
  ...jest.requireActual("@/lib/paynow"),
  buildPayNowPayload: (...a: unknown[]) => mockBuild(...a),
}));
jest.mock("qrcode", () => ({
  __esModule: true,
  default: { toDataURL: async (p: string) => `data:${p}` },
}));
const mockPackage = jest.fn();
const mockInvoice = jest.fn();
jest.mock("../dao/paynow.repo", () => ({
  fetchPackageForPay: (...a: unknown[]) => mockPackage(...a),
  fetchInvoiceForPay: (...a: unknown[]) => mockInvoice(...a),
}));
jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: usePayNow test reached the real supabase client");
});

import { usePayNow } from "./usePayNow";

const TENANT = { display_name: "Orca Swim", paynow_qr_url: null, paynow_uen: "201912345A", paynow_mobile: null };

beforeEach(() => {
  jest.replaceProperty(Platform, "OS", "web");
  for (const k of Object.keys(mockParams)) delete mockParams[k as keyof typeof mockParams];
  mockBuild.mockReset();
  mockPackage.mockReset();
  mockInvoice.mockReset();
  mockInvoice.mockResolvedValue({
    data: { net_amount: "120.00", billing_month: "2026-11", reference_number: "INV-2026-0001", tenants: TENANT },
  });
  mockPackage.mockResolvedValue({
    data: { name: "10 lessons", amount_payable: "300.00", reference_number: "PKG-2026-0001", tenants: TENANT },
  });
});

afterEach(() => jest.restoreAllMocks());

describe("usePayNow", () => {
  it("a payload that throws leaves no QR but the payable PayNow ID", async () => {
    mockParams.invoiceId = "inv-1";
    mockBuild.mockImplementation(() => {
      throw new Error("dubious payload");
    });
    const { result } = renderHook(() => usePayNow());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mockBuild).toHaveBeenCalledTimes(1);
    expect(result.current.dynamicQr).toBeNull();
    expect(result.current.proxy).toEqual({ type: "uen", value: "201912345A" });
    expect(result.current.showPayableId).toBe(true);
    expect(result.current.unconfigured).toBe(false);
    expect(result.current.netAmount).toBe(120);
  });

  it("a package id takes precedence over an invoice id", async () => {
    mockParams.invoiceId = "inv-1";
    mockParams.packageId = "pkg-1";
    mockBuild.mockReturnValue("PAYLOAD");
    const { result } = renderHook(() => usePayNow());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mockInvoice).not.toHaveBeenCalled();
    expect(mockPackage).toHaveBeenCalledWith("pkg-1");
    expect(result.current.netAmount).toBe(300);
    expect(result.current.reference).toBe("PKG-2026-0001");
    expect(result.current.dynamicQr).toBe("data:PAYLOAD");
  });
});
