import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, render, screen } from "@testing-library/react";

const { starts, prices, activate } = vi.hoisted(() => ({
  starts: {} as Record<string, (v: string) => void>,
  prices: {} as Record<string, (v: unknown) => void>,
  activate: vi.fn(async (_id: string, _start: string) => ({ error: null })),
}));
vi.mock("../dao/packages.rpc", () => ({
  fetchSuggestedStart: (parent: string) => new Promise((r) => { starts[parent] = r; }),
  fetchPreviewPrice: (parent: string) => new Promise((r) => { prices[parent] = r; }),
  invokePackageEmail: async () => ({}),
}));
vi.mock("../dao/packages.repo", () => ({
  activatePendingPurchase: activate,
  findConvertedReferral: async () => ({ data: null }),
}));
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: reached the real supabase client");
});

import { usePurchaseActions } from "./usePurchaseActions";
import { useSale } from "./useSale";
import { ConfirmPaymentModal } from "../ui/ConfirmPaymentModal";
import { SaleModal } from "../ui/SaleModal";
import type { Product, Purchase } from "../types";

const purchase = (id: string, start_date: string | null = null) =>
  ({ id, name: id, parent_id: id, parent_name: id, product_id: "x", student_id: null, start_date,
     offered_by: null, discount_amount: 0, amount_payable: 100, total_value: 100 }) as unknown as Purchase;
const shared = { setBusy: vi.fn(), setError: vi.fn(), reload: vi.fn() };

beforeEach(() => vi.clearAllMocks());

describe("Confirm payment: the start date belongs to the purchase on screen", () => {
  const setup = () => renderHook(() => usePurchaseActions(shared));
  const modal = (a: ReturnType<typeof usePurchaseActions>) =>
    render(
      <ConfirmPaymentModal confirming={a.confirming} confirmStart={a.confirmStart} setConfirmStart={a.setConfirmStart}
        busy={false} setConfirming={a.setConfirming} confirmPurchase={a.confirmPurchase} />
    );
  const payButton = () => screen.getByRole("button", { name: "Payment received" }) as HTMLButtonElement;

  it("the next purchase opens blank and cannot be confirmed until its own date arrives", async () => {
    const { result } = setup();
    act(() => result.current.setConfirming(purchase("A")));
    await act(async () => starts.A("2027-03-01"));
    expect(result.current.confirmStart).toBe("2027-03-01");
    act(() => result.current.setConfirming(null));
    act(() => result.current.setConfirming(purchase("B")));
    expect(result.current.confirmStart).toBe("");
    const view = modal(result.current);
    expect(payButton().disabled).toBe(true);
    view.unmount();

    await act(async () => starts.B("2026-12-20"));
    modal(result.current);
    expect(payButton().disabled).toBe(false);
    await act(async () => { await result.current.confirmPurchase(purchase("B")); });
    expect(activate).toHaveBeenCalledWith("B", "2026-12-20");
  });

  it("a late answer for the previous purchase is ignored", async () => {
    const { result } = setup();
    act(() => result.current.setConfirming(purchase("A")));
    act(() => result.current.setConfirming(purchase("B")));
    await act(async () => starts.B("2026-12-20"));
    await act(async () => starts.A("2027-03-01"));
    expect(result.current.confirmStart).toBe("2026-12-20");
  });

  it("a date typed before the answer arrives is kept", async () => {
    const { result } = setup();
    act(() => result.current.setConfirming(purchase("A")));
    act(() => result.current.setConfirmStart("2026-12-25"));
    await act(async () => starts.A("2027-03-01"));
    expect(result.current.confirmStart).toBe("2026-12-25");
  });
});

describe("Record a sale: date and price belong to the family on screen", () => {
  const product = { id: "x", name: "x", lesson_count: 5, rate_per_lesson: 30, validity_weeks: 10, is_active: true,
    holder_count: 0, single_child: false, category_id: null, category_name: null } as Product;
  function open(parent: string) {
    const hook = renderHook(() => useSale({ ...shared, products: [product] }));
    act(() => {
      hook.result.current.setSaleModal(true);
      hook.result.current.setSaleParent(parent);
      hook.result.current.setSaleProduct("x");
    });
    return hook;
  }

  it("a late answer for the previous family is ignored", async () => {
    const { result } = open("A");
    act(() => result.current.setSaleParent("B"));
    await act(async () => { starts.B("2026-12-20"); prices.B({ total: 100, discount: 0, payable: 100 }); });
    await act(async () => { starts.A("2027-03-01"); prices.A({ total: 100, discount: 20, payable: 80 }); });
    expect([result.current.saleStart, result.current.salePreview?.payable]).toEqual(["2026-12-20", 100]);
  });

  it("switching family clears the old date and price, and blocks the sale until the new date arrives", async () => {
    const { result } = open("A");
    await act(async () => { starts.A("2027-03-01"); prices.A({ total: 100, discount: 20, payable: 80 }); });
    act(() => result.current.setSaleParent("B"));
    expect([result.current.saleStart, result.current.salePreview]).toEqual(["", null]);
    render(<SaleModal form={result.current} parents={[]} activeProducts={[product]} busy={false} />);
    expect((screen.getByRole("button", { name: "Record sale" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("a date typed before the answer arrives is kept", async () => {
    const { result } = open("A");
    act(() => result.current.setSaleStart("2026-12-25"));
    await act(async () => starts.A("2027-03-01"));
    expect(result.current.saleStart).toBe("2026-12-25");
  });
});
