import { it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ProductsTable } from "./ProductsTable";
import { CategoriesSection } from "./CategoriesSection";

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

it("keeps category help separate from the category heading", () => {
  render(<CategoriesSection categories={[]} activeProducts={[]} tenantDefaultProduct={null} busy={false}
    newCategory="" setNewCategory={vi.fn()} addCategory={vi.fn()} removeCategory={vi.fn()}
    setCategoryDefault={vi.fn()} setCategoryCapacity={vi.fn()} setAllClassesDefault={vi.fn()} />);
  expect(screen.getByRole("heading", { name: "Class categories" }).querySelector("button")).toBeNull();
  expect(screen.getByRole("button", { name: "About default capacity" })).toBeTruthy();
});

vi.mock("../dao/productPage.rpc", () => ({
  fetchProductPage: async () => ({ rows: [], offset: 0, total: 0, scopeTotal: 0, revision: "a".repeat(64) }),
  fetchProductChoices: vi.fn(),
}));
