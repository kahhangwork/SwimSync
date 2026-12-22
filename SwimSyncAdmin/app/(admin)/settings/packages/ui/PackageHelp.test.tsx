import { it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ProductsTable } from "./ProductsTable";

it("keeps the catalogue heading and its actions together when help opens", () => {
  const add = vi.fn();
  render(<ProductsTable canEdit products={[]} loading={false} busy={false} setProductActive={vi.fn()} openProductModal={add} />);
  const heading = screen.getByRole("heading", { name: "What you sell" });
  expect(heading.querySelector("button")).toBeNull();
  expect(heading.parentElement?.parentElement?.classList.contains("mb-8")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "About package terms" }));
  expect(screen.getByText(/Existing purchases keep their terms/)).toBeTruthy();
  expect(add).not.toHaveBeenCalled();
});

vi.mock("@/app/(admin)/packages/dao/productPage.rpc", () => ({
  fetchProductPage: async () => ({ rows: [], offset: 0, total: 0, scopeTotal: 0, revision: "a".repeat(64) }),
  fetchProductChoices: vi.fn(),
}));
