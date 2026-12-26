import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useSale } from "./useSale";
import { usePurchaseActions } from "./usePurchaseActions";
import { useExtend } from "./useExtend";
import { useChangeChild } from "./useChangeChild";
import { useBacklogDraw } from "./useBacklogDraw";
import type { Product, Purchase } from "../types";

const { review, write, email, fetchBacklogPage } = vi.hoisted(() => ({
  review: vi.fn(),
  write: vi.fn(async () => ({ error: null, data: "package" })),
  email: vi.fn(async () => ({})),
  fetchBacklogPage: vi.fn(),
}));
vi.mock("@/components/LessonReview", () => ({ useLessonReview: () => ({ enabled: true, review }) }));
vi.mock("../dao/packages.repo", () => ({
  insertPurchase: write, activatePendingPurchase: write,
  findConvertedReferral: async () => ({ data: { id: "referral" } }),
  findReferrerReward: async () => ({ data: { id: "reward" } }),
}));
vi.mock("../dao/packages.rpc", () => ({
  myTenantId: async () => "school",
  fetchSuggestedStart: async () => "2026-09-15",
  fetchPreviewPrice: async () => ({ total: 300, discount: 20, payable: 280 }),
  recordCarriedOverPackage: write, extendPackageTo: write, reassignPackageChild: write,
  drawPreviewedLessons: write, invokePackageEmail: email,
}));
vi.mock("../dao/backlogPage.rpc", () => ({ fetchBacklogPage }));

const products = [{ id: "ten", lesson_count: 10, single_child: true, is_active: true } as Product];
const childOptions = new Map([["mum", [{ id: "ava", name: "Ava" }]]]);
const purchase = { id: "package", parent_id: "mum", student_id: "ben", product_id: "ten",
  start_date: "2026-09-01", expires_on: "2026-09-30" } as Purchase;
const shared = { reload: vi.fn(), setBusy: vi.fn(), setError: vi.fn(), onActivated: vi.fn(), onCovered: vi.fn() };
const cases = [
  ["sale", { parent: "mum", product: "ten", student: "ava", start: "2026-09-08" }],
  ["carry", { parent: "mum", product: "ten", student: "ava", start: "2026-08-02", remaining: 3 }],
  ["activate", { package: "package", start: "2026-09-01" }],
  ["extend", { package: "package", seen_end: "2026-09-30", end: "2026-10-07", reason: "Travel" }],
  ["reassign", { package: "package", student: "ava" }],
  ["reconcile", { package: "package" }],
] as const;

async function open(action: typeof cases[number][0]) {
  const { result } = renderHook(() => ({
    sale: useSale({ ...shared, products, childOptions }),
    payment: usePurchaseActions(shared),
    extend: useExtend(shared),
    move: useChangeChild({ ...shared, childOptions }),
    backlog: useBacklogDraw(shared),
  }));
  await act(async () => {
    const { sale, payment, extend, move } = result.current;
    if (action === "sale" || action === "carry") {
      sale.setSaleModal(true);
      sale.setSaleParent("mum");
      sale.setSaleProduct("ten");
      sale.setCarried(action === "carry");
      sale.setCarriedStart("2026-08-02");
      sale.setCarriedLessons("3");
    }
    if (action === "activate") payment.setConfirming(purchase);
    if (action === "extend") extend.openExtend(purchase);
    if (action === "reassign") move.openChangeChild(purchase);
  });
  act(() => {
    if (action === "sale") result.current.sale.setSaleStart("2026-09-08");
    if (action === "extend") result.current.extend.setExtendReason(" Travel ");
  });
  return {
    result,
    submit: async () => {
      const { sale, payment, extend, move, backlog } = result.current;
      await act(async () => {
        switch (action) {
          case "sale": return sale.recordSale();
          case "carry": return sale.recordCarried();
          case "activate": return payment.confirmPurchase(purchase);
          case "extend": return extend.submitExtend();
          case "reassign": return move.saveChangeChild();
          case "reconcile": return backlog.check(purchase.id, "Ten");
        }
      });
    },
  };
}

beforeEach(() => vi.clearAllMocks());

it.each(cases)("keeps %s open after cancellation or refusal, then refreshes once on confirmation", async (action, args) => {
  const { result, submit } = await open(action);
  for (const error of [null, "The result has changed."]) {
    review.mockResolvedValueOnce({ confirmed: false, packageId: null, error, code: error ? "PV002" : null });
    await submit();
    expect(review).toHaveBeenLastCalledWith(action, args);
    expect(write).not.toHaveBeenCalled();
    expect(shared.reload).not.toHaveBeenCalled();
    expect(email).not.toHaveBeenCalled();
    expect(shared.setBusy).not.toHaveBeenLastCalledWith(true);
    const { sale, payment, extend, move, backlog } = result.current;
    if (action === "sale" || action === "carry") {
      expect(sale.saleModal).toBe(true);
      expect(sale.saleError).toBe(error);
    } else if (action === "activate") {
      expect(payment.confirming).toBe(purchase);
      expect(payment.confirmError).toBe(error);
    } else if (action === "extend") {
      expect(extend.extending).toBe(purchase);
      expect(extend.extendError).toBe(error);
    } else if (action === "reassign") {
      expect(move.target).toBe(purchase);
      expect(move.changeError).toBe(error);
    } else {
      expect(backlog.checking).toBeNull();
      expect(shared.setError).toHaveBeenLastCalledWith(error);
    }
  }
  review.mockResolvedValueOnce({ confirmed: true, packageId: "package", error: null, code: null });
  await submit();
  expect(review).toHaveBeenCalledTimes(3);
  expect(review).toHaveBeenLastCalledWith(action, args);
  expect(shared.reload).toHaveBeenCalledTimes(1);
  expect(write).not.toHaveBeenCalled();
  expect(fetchBacklogPage).not.toHaveBeenCalled();
  expect(shared.onActivated).not.toHaveBeenCalled();
  expect(shared.onCovered).not.toHaveBeenCalled();
  expect(result.current.sale.saleModal).toBe(false);
  expect(result.current.payment.confirming).toBeNull();
  expect(result.current.extend.extending).toBeNull();
  expect(result.current.move.target).toBeNull();
  expect(result.current.backlog.backlog).toBeNull();
  expect(email.mock.calls).toEqual(action === "activate" ? [
    [{ type: "confirmed", package_id: "package" }], [{ type: "referral_reward", reward_id: "reward" }],
  ] : []);
});
it("reloads the list after a competing extension", async () => {
  review.mockResolvedValueOnce({ confirmed: false, code: "PK003", error: "Changed date" });
  const { submit } = await open("extend");
  await submit();
  expect(shared.reload).toHaveBeenCalledTimes(1);
  expect(write).not.toHaveBeenCalled();
});
