import { expect, it, vi } from "vitest";
import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { useSale } from "../domain/useSale";
import { SaleModal } from "./SaleModal";

vi.mock("../dao/packages.repo", () => ({}));
vi.mock("../dao/packages.rpc", () => ({}));

it.each([false, true])("blocks submission but permits cancellation after picker loss, carried=%s", carried => {
  const products = [{ id: "pack", name: "Pack", category_id: null, category_name: null,
    lesson_count: 10, rate_per_lesson: 30, validity_weeks: 12, no_expiry: false, is_active: true, holder_count: 0, single_child: false }];
  const { result } = renderHook(() => useSale({
    products, childOptions: new Map(), productName: () => "Pack", setBusy: vi.fn(), setError: vi.fn(),
    reload: vi.fn(), onActivated: vi.fn(),
  }));
  const form = { ...result.current, saleModal: true, saleParent: "family", saleProduct: "pack",
    selectedProduct: products[0], saleStart: "2026-09-15", carried, carriedStart: "2026-09-15", carriedLessons: "5",
    recordSale: vi.fn(), recordCarried: vi.fn(), setSaleModal: vi.fn() };
  const props = { form, parents: [{ id: "family", name: "Family" }], activeProducts: products, busy: false };
  const { rerender } = render(<SaleModal {...props} />);
  const submit = () => screen.getByRole("button", { name: carried ? "Bring in package" : "Record sale" }) as HTMLButtonElement;
  expect(submit().disabled).toBe(false);
  rerender(<SaleModal {...props} unavailable />);
  expect(submit().disabled).toBe(true);
  fireEvent.click(submit());
  expect(form.recordSale).not.toHaveBeenCalled();
  expect(form.recordCarried).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(form.setSaleModal).toHaveBeenCalledWith(false);
});
