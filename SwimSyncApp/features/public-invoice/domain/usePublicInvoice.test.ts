import { act, renderHook, waitFor } from "@testing-library/react-native";

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ token: "tok-1" }),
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
let mockConfirmed: Promise<void> | null = null;
const mockNotice = jest.fn();
jest.mock("@/lib/confirm", () => ({
  showNotice: (...a: unknown[]) => mockNotice(...a),
  confirmAction: (_t: string, _m: string, onYes: () => Promise<void>) => {
    mockConfirmed = onYes();
  },
}));
const mockFetchInvoice = jest.fn();
const mockPostClaim = jest.fn();
jest.mock("../dao/publicInvoice.api", () => ({
  fetchPublicInvoice: (...a: unknown[]) => mockFetchInvoice(...a),
  postPublicInvoiceClaim: (...a: unknown[]) => mockPostClaim(...a),
}));

import { usePublicInvoice } from "./usePublicInvoice";

const INVOICE = {
  business_name: "Orca Swim",
  paynow_uen: "201912345A",
  paynow_mobile: null,
  reference: "INV-2026-0001",
  amount: 120,
  billing_month: "2026-11",
  status: "outstanding",
  paid_claimed_at: null,
  due_date: "2026-12-07",
  is_overdue: false,
  students: ["Ava"],
};

beforeEach(() => {
  mockConfirmed = null;
  mockBuild.mockReset();
  mockFetchInvoice.mockReset();
  mockPostClaim.mockReset();
  mockFetchInvoice.mockResolvedValue({ ok: true, json: async () => INVOICE });
});

describe("usePublicInvoice", () => {
  it("a payload that throws renders not found, never a wrong QR", async () => {
    mockBuild.mockImplementation(() => {
      throw new Error("dubious payload");
    });
    const { result } = renderHook(() => usePublicInvoice());
    await waitFor(() => expect(mockBuild).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.state).toBe("not_found"));
    expect(result.current.qrDataUrl).toBeNull();
  });

  it.each([
    ["a dropped connection", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["a refusal", () => Promise.resolve({ ok: false })],
  ])("%s: the claim is said to be not saved, and can be pressed again", async (_name, answer) => {
    mockBuild.mockReturnValue("PAYLOAD");
    mockNotice.mockClear();
    mockPostClaim.mockImplementation(answer);
    const { result } = renderHook(() => usePublicInvoice());
    await waitFor(() => expect(result.current.state).toBe("ready"));
    act(() => {
      result.current.claimPaid();
    });
    expect(result.current.claiming).toBe(true);
    await act(async () => {
      await mockConfirmed!;
    });
    expect(mockPostClaim).toHaveBeenCalledWith("tok-1");
    expect(result.current.claiming).toBe(false);
    expect(result.current.invoice?.paid_claimed_at).toBeNull();
    expect(mockNotice).toHaveBeenCalledWith("Not saved", expect.stringMatching(/could not be saved/));
  });
});
