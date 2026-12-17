import { act, renderHook } from "@testing-library/react-native";

const mockParams = { id: "A" };
jest.mock("expo-router", () => ({ useLocalSearchParams: () => mockParams }));
jest.mock("@/store/useAppStore", () => ({
  useAppStore: (sel: (s: unknown) => unknown) => sel({ showToast: () => {} }),
}));
const mockAnswers: Record<string, (v: unknown) => void> = {};
jest.mock("../dao/invoiceDetail.repo", () => ({
  fetchInvoiceDetail: (id: string) => new Promise((r) => { mockAnswers[id] = r; }),
  fetchAppliedCreditNotes: async () => ({ data: [] }),
  fetchPackageApplications: async () => ({ data: [] }),
  fetchSessionCoach: async () => ({ data: null }),
}));
let mockClaimed: (v: unknown) => void = () => {};
jest.mock("../dao/invoiceDetail.rpc", () => ({ claimInvoicePaid: () => new Promise((r) => { mockClaimed = r; }) }));
jest.mock("@/lib/confirm", () => ({ confirmAction: (_t: string, _m: string, go: () => void) => go() }));
jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useInvoiceDetail test reached the real supabase client");
});

import { useInvoiceDetail } from "./useInvoiceDetail";

const row = (id: string) => ({ data: { id, billing_month: "2026-11", invoice_items: [], tenants: null } });
const STAMP = "2026-12-17T04:00:00+00:00";

it("a late answer for the previous invoice is ignored", async () => {
  const { result, rerender } = renderHook(() => useInvoiceDetail());
  mockParams.id = "B";
  rerender({});
  await act(async () => mockAnswers.B(row("B")));
  await act(async () => mockAnswers.A(row("A")));
  expect(result.current.invoice?.id).toBe("B");
  expect(result.current.loading).toBe(false);
});

it("a claim tags the invoice it was pressed on", async () => {
  mockParams.id = "A";
  const { result } = renderHook(() => useInvoiceDetail());
  await act(async () => mockAnswers.A(row("A")));
  act(() => result.current.claimPaid());
  await act(async () => mockClaimed({ data: STAMP, error: null }));
  expect(result.current.invoice).toMatchObject({ id: "A", paid_claimed_at: STAMP });
});

it("a late claim does not tag the next invoice", async () => {
  mockParams.id = "A";
  const { result, rerender } = renderHook(() => useInvoiceDetail());
  await act(async () => mockAnswers.A(row("A")));
  act(() => result.current.claimPaid());
  mockParams.id = "B";
  rerender({});
  await act(async () => mockAnswers.B(row("B")));
  await act(async () => mockClaimed({ data: STAMP, error: null }));
  expect(result.current.invoice?.id).toBe("B");
  expect(result.current.invoice?.paid_claimed_at ?? null).toBeNull();
});
