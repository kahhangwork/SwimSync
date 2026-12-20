import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { ProductsTable } from "./ProductsTable";
import type { Product } from "../types";

const { fetchProductPage, fetchProductChoices } = vi.hoisted(() => ({
  fetchProductPage: vi.fn(), fetchProductChoices: vi.fn(),
}));
vi.mock("../dao/productPage.rpc", () => ({ fetchProductPage, fetchProductChoices }));

beforeEach(() => { fetchProductPage.mockReset(); fetchProductChoices.mockReset(); });

const product = (n: number): Product => ({
  id: "00000000-0000-0000-0000-" + String(n).padStart(12, "0"), name: "Twin",
  lesson_count: 10, validity_weeks: n === 51 ? 24 : 12, rate_per_lesson: 10,
  category_id: null, category_name: null, single_child: false, is_active: n !== 51, holder_count: 0,
});
const products = Array.from({ length: 51 }, (_, i) => product(i + 1));
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("pages and sorts on the server and reoffers the retired product from the second page", async () => {
  const setProductActive = vi.fn();
  fetchProductPage.mockImplementation(async ({ offset }) => ({
    offset, total: 51, scopeTotal: 51, revision: "a".repeat(64), rows: products.slice(offset, offset + 50),
  }));
  render(<ProductsTable products={products} loading={false} busy={false}
    setProductActive={setProductActive} openProductModal={vi.fn()} />);
  await screen.findByText("1–50 of 51");
  expect(fetchProductPage.mock.lastCall?.[0]).toMatchObject({
    searchField: "name", offset: 0, limit: 50, sort: { key: "name", dir: "asc" },
  });
  press("Next");
  await screen.findByText("51–51 of 51");
  press("Reoffer");
  expect(setProductActive).toHaveBeenCalledWith(products[50], true);
  press("Price");
  await screen.findByText("1–50 of 51");
  expect(fetchProductPage.mock.lastCall?.[0]).toMatchObject({ offset: 0, sort: { key: "price", dir: "desc" } });
});

it("distinguishes equal-price namesakes by terms, filters by ID and clears the selection", async () => {
  const twin = products[50];
  const page = { offset: 0, total: 1, scopeTotal: 51, revision: "a".repeat(64) };
  fetchProductPage.mockResolvedValue({ ...page, rows: [products[0]] });
  fetchProductChoices.mockResolvedValue({ ...page, rows: [
    { value: twin.id, label: "Twin · All classes · S$100.00 · Shared across siblings · Retired · " + twin.id },
  ] });
  render(<ProductsTable products={products} loading={false} busy={false}
    setProductActive={vi.fn()} openProductModal={vi.fn()} />);
  await screen.findByRole("button", { name: "Filters" });
  press("Filters");
  expect(screen.getAllByRole("option")).toHaveLength(8);
  const choice = await screen.findByRole("checkbox", { name: /24 weeks/i });
  expect(choice.closest("label")?.textContent).toMatch(/10 lessons/i);
  fireEvent.click(choice);
  press("Apply");
  await waitFor(() => expect(fetchProductPage.mock.lastCall?.[0].filters).toEqual({ name: [twin.id] }));
  press("Clear all");
  await waitFor(() => expect(fetchProductPage.mock.lastCall?.[0].filters).toEqual({}));
});

const props = { products, busy: false, loading: false, setProductActive: vi.fn(), openProductModal: vi.fn() };

it.each(["Next", "Price"])("keeps keyboard focus on %s while loading the new query", async name => {
  fetchProductPage.mockResolvedValueOnce({
    offset: 0, total: 51, scopeTotal: 51, revision: "a".repeat(64), rows: products.slice(0, 50),
  }).mockImplementationOnce(() => new Promise(() => {}));
  render(<ProductsTable {...props} />);
  const button = await screen.findByRole("button", { name });
  button.focus();
  fireEvent.click(button);
  expect(document.activeElement === button).toBe(true);
});

it("refreshes products when a save finishes reloading the forms", async () => {
  const page = { offset: 0, total: 1, scopeTotal: 1, revision: "a".repeat(64) };
  fetchProductPage.mockResolvedValueOnce({ ...page, rows: [products[0]] })
    .mockResolvedValueOnce({ ...page, rows: [{ ...products[0], is_active: false }] });
  const { rerender } = render(<ProductsTable {...props} />);
  await screen.findByRole("button", { name: "Retire" });
  rerender(<ProductsTable {...props} loading refreshVersion={1} />);
  rerender(<ProductsTable {...props} refreshVersion={1} />);
  await screen.findByRole("button", { name: "Reoffer" });
});

it("retries the full catalogue for forms after a load failure", async () => {
  fetchProductPage.mockRejectedValueOnce(new Error("offline"));
  const reloadAll = vi.fn(async () => {});
  render(<ProductsTable {...props} reloadAll={reloadAll} />);
  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
  expect(reloadAll).toHaveBeenCalledOnce();
});

const firstPage = { offset: 0, total: 1, scopeTotal: 1, revision: "a".repeat(64), rows: [products[0]] };

it("loads one page when the initial picker load finishes", async () => {
  fetchProductPage.mockResolvedValue(firstPage);
  const { rerender } = render(<ProductsTable {...props} loading />);
  rerender(<ProductsTable {...props} />);
  await screen.findByRole("button", { name: "Retire" });
  expect(fetchProductPage).toHaveBeenCalledOnce();
  expect(fetchProductPage.mock.calls[0][0].limit).toBe(50);
});

it("does not describe the old total as matches for a pending search", async () => {
  const page = { total: 51, scopeTotal: 51, revision: "a".repeat(64) };
  fetchProductPage.mockResolvedValueOnce({ ...page, offset: 0, rows: products.slice(0, 50) })
    .mockResolvedValueOnce({ ...page, offset: 50, rows: products.slice(50) })
    .mockImplementation(() => new Promise(() => {}));
  render(<ProductsTable {...props} products={[]} catalogueFailed />);
  await screen.findByText("1–50 of 51");
  press("Next");
  await screen.findByRole("button", { name: "Reoffer" });
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Unknown" } });
  expect(screen.queryByTestId("list-count")?.textContent).toBeUndefined();
  expect(screen.queryByText("1–50 of 51")).toBeNull();
});

it("retries failed pickers even when the table loaded", async () => {
  fetchProductPage.mockResolvedValue(firstPage);
  const reloadAll = vi.fn(async () => {});
  render(<ProductsTable {...props} products={[]} catalogueFailed reloadAll={reloadAll} />);
  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
  expect(reloadAll).toHaveBeenCalledOnce();
});

it("refreshes the table when a save overlaps the initial picker load", async () => {
  fetchProductPage.mockResolvedValueOnce(firstPage)
    .mockResolvedValueOnce({ ...firstPage, rows: [{ ...products[0], is_active: false }] });
  const { rerender } = render(<ProductsTable {...props} loading />);
  await waitFor(() => expect(fetchProductPage).toHaveBeenCalledOnce());
  rerender(<ProductsTable {...props} loading refreshVersion={1} />);
  rerender(<ProductsTable {...props} refreshVersion={1} />);
  await screen.findByRole("button", { name: "Reoffer" });
});
