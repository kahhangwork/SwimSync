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
  it("a payload that throws keeps the page, with no QR", async () => {
    mockBuild.mockImplementation(() => {
      throw new Error("dubious payload");
    });
    const { result } = renderHook(() => usePublicInvoice());
    await waitFor(() => expect(mockBuild).toHaveBeenCalledTimes(1));
    expect(result.current.state).toBe("ready");
    expect(result.current.qrDataUrl).toBeNull();
  });

  it.each([
    ["a dropped connection", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["a busy server", () => Promise.resolve({ ok: false, status: 429 })],
    ["a server error", () => Promise.resolve({ ok: false, status: 500 })],
  ])("%s never says the link is dead, and trying again opens it", async (_name, answer) => {
    mockFetchInvoice.mockImplementationOnce(answer);
    const { result } = renderHook(() => usePublicInvoice());
    await waitFor(() => expect(result.current.state).toBe("failed"));
    act(() => result.current.retry());
    expect(result.current.state).toBe("loading");
    await waitFor(() => expect(result.current.state).toBe("ready"));
    expect(mockFetchInvoice).toHaveBeenCalledTimes(2);
  });

  it("a link the server doesn't know is dead", async () => {
    mockFetchInvoice.mockResolvedValue({ ok: false, status: 404 });
    const { result } = renderHook(() => usePublicInvoice());
    await waitFor(() => expect(result.current.state).toBe("not_found"));
  });

  it.each([
    ["a dropped connection", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["a refusal", () => Promise.resolve({ ok: false, status: 500 })],
    ["a refusal while the link still opens", () => Promise.resolve({ ok: false, status: 404 })],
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

  it("a link replaced while the page was open: says to ask for a new link, never to press again", async () => {
    mockBuild.mockReturnValue("PAYLOAD");
    mockNotice.mockClear();
    const { result } = renderHook(() => usePublicInvoice());
    await waitFor(() => expect(result.current.state).toBe("ready"));
    mockFetchInvoice.mockResolvedValue({ ok: false, status: 404 });
    mockPostClaim.mockResolvedValue({ ok: false, status: 404 });
    act(() => {
      result.current.claimPaid();
    });
    await act(async () => {
      await mockConfirmed!;
    });
    expect(mockNotice).toHaveBeenCalledTimes(1);
    expect(mockNotice).toHaveBeenCalledWith("Payment not recorded", expect.stringMatching(/no longer works.*don't pay again.*ask for a new link/));
    expect(result.current.claiming).toBe(false);
    expect(result.current.state).toBe("not_found");
  });

  it.each([
    ["the school settled it", { status: "paid" }],
    ["the payment was recorded after all", { status: "outstanding", paid_claimed_at: "2026-12-02T02:00:00Z" }],
  ])("%s while the page was open: shows that, with no message to press again", async (_name, latest) => {
    mockBuild.mockReturnValue("PAYLOAD");
    mockNotice.mockClear();
    const { result } = renderHook(() => usePublicInvoice());
    await waitFor(() => expect(result.current.state).toBe("ready"));
    mockFetchInvoice.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ...INVOICE, ...latest }) });
    mockPostClaim.mockResolvedValue({ ok: false, status: 404 });
    act(() => {
      result.current.claimPaid();
    });
    await act(async () => {
      await mockConfirmed!;
    });
    expect(result.current.invoice).toMatchObject(latest);
    expect(result.current.state).toBe("ready");
    expect(mockNotice).not.toHaveBeenCalled();
  });
});
