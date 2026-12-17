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
jest.mock("../dao/invoiceDetail.rpc", () => ({ claimInvoicePaid: async () => ({ data: null, error: null }) }));
jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useInvoiceDetail test reached the real supabase client");
});

import { useInvoiceDetail } from "./useInvoiceDetail";

it("a late answer for the previous invoice is ignored", async () => {
  const { result, rerender } = renderHook(() => useInvoiceDetail());
  mockParams.id = "B";
  rerender({});
  const row = (id: string) => ({ data: { id, billing_month: "2026-11", invoice_items: [], tenants: null } });
  await act(async () => mockAnswers.B(row("B")));
  await act(async () => mockAnswers.A(row("A")));
  expect(result.current.invoice?.id).toBe("B");
  expect(result.current.loading).toBe(false);
});
