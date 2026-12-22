import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi, type Mock } from "vitest";
import { ProductsTable } from "./ProductsTable";
import type { Product } from "@/app/(admin)/packages/types";

let fetchProductPage: Mock;
let fetchProductChoices: Mock;
vi.mock("@/app/(admin)/packages/dao/productPage.rpc", () => ({
  get fetchProductPage() { return fetchProductPage; },
  get fetchProductChoices() { return fetchProductChoices; },
}));

beforeEach(() => {
  fetchProductPage = vi.fn();
  fetchProductChoices = vi.fn();
});

const product = (n: number): Product => ({
  id: "00000000-0000-0000-0000-" + String(n).padStart(12, "0"), name: "Twin",
  lesson_count: 10, validity_weeks: n === 51 ? 24 : 12, no_expiry: false, rate_per_lesson: 10,
  category_id: null, category_name: null, single_child: false, is_active: n !== 51, holder_count: 0,
});
const products = Array.from({ length: 51 }, (_, i) => product(i + 1));
const retired = () => screen.getByRole("checkbox", { name: "Show retired" }) as HTMLInputElement;
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("pages and sorts on the server and reoffers the retired product from the second page", async () => {
  const setProductActive = vi.fn();
  fetchProductPage.mockImplementation(async ({ offset }, include = true) => {
    const rows = products.filter(p => include || p.is_active);
    return { offset, total: rows.length, scopeTotal: 51, revision: "a".repeat(64), rows: rows.slice(offset, offset + 50) };
  });
  render(<ProductsTable canEdit products={products} loading={false} busy={false}
    setProductActive={setProductActive} openProductModal={vi.fn()} />);
  await screen.findAllByRole("button", { name: "Retire" });
  expect(fetchProductPage.mock.lastCall?.[1]).toBe(false);
  expect(retired().checked).toBe(false);
  expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
  fireEvent.click(retired());
  await screen.findByText("1–50 of 51");
  expect(fetchProductPage.mock.lastCall?.[1]).toBe(true);
  expect(fetchProductPage.mock.lastCall?.[0]).toMatchObject({
    searchField: "name", offset: 0, limit: 50, sort: { key: "name", dir: "asc" },
  });
  press("Next");
  await screen.findByText("51–51 of 51");
  press("Reoffer");
  expect(setProductActive).toHaveBeenCalledWith(products[50], true);
  fireEvent.click(retired());
  await waitFor(() => expect(fetchProductPage.mock.lastCall).toEqual([expect.objectContaining({ offset: 0 }), false]));
  fireEvent.click(retired());
  await screen.findByText("1–50 of 51");
  press("Next");
  await screen.findByText("51–51 of 51");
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
  render(<ProductsTable canEdit products={products} loading={false} busy={false}
    setProductActive={vi.fn()} openProductModal={vi.fn()} />);
  await screen.findByRole("button", { name: "Filters" });
  fireEvent.click(retired());
  await screen.findByRole("button", { name: "Retire" });
  press("Filters");
  expect(screen.getAllByRole("option")).toHaveLength(8);
  const choice = await screen.findByRole("checkbox", { name: /24 weeks/i });
  expect(fetchProductChoices.mock.lastCall).toEqual([expect.anything(), "name", true]);
  expect(choice.closest("label")?.textContent).toMatch(/10 lessons/i);
  fireEvent.click(choice);
  press("Apply");
  await waitFor(() => expect(fetchProductPage.mock.lastCall?.[0].filters).toEqual({ name: [twin.id] }));
  press("Clear all");
  await waitFor(() => expect(fetchProductPage.mock.lastCall?.[0].filters).toEqual({}));
  expect(fetchProductPage.mock.lastCall?.[1]).toBe(false);
  expect(retired().checked).toBe(false);
});

const props = { canEdit: true, products, busy: false, loading: false, setProductActive: vi.fn(), openProductModal: vi.fn() };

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
    .mockResolvedValueOnce({ ...page, rows: [{ ...products[0], name: "Refreshed" }] });
  const { rerender } = render(<ProductsTable {...props} />);
  await screen.findByRole("button", { name: "Retire" });
  rerender(<ProductsTable {...props} loading refreshVersion={1} />);
  rerender(<ProductsTable {...props} refreshVersion={1} />);
  await screen.findByText("Refreshed");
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
    .mockResolvedValueOnce({ ...page, offset: 50, rows: [product(52)] })
    .mockImplementation(() => new Promise(() => {}));
  render(<ProductsTable {...props} products={[]} catalogueFailed />);
  await screen.findByText("1–50 of 51");
  press("Next");
  await screen.findByRole("button", { name: "Retire" });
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
    .mockResolvedValueOnce({ ...firstPage, rows: [{ ...products[0], name: "Refreshed" }] });
  const { rerender } = render(<ProductsTable {...props} loading />);
  await waitFor(() => expect(fetchProductPage).toHaveBeenCalledOnce());
  rerender(<ProductsTable {...props} loading refreshVersion={1} />);
  rerender(<ProductsTable {...props} refreshVersion={1} />);
  await screen.findByText("Refreshed");
});

it("offers Show retired for an all-retired catalogue and scopes choices to active by default", async () => {
  fetchProductPage.mockImplementation(async (_, include = true) => ({
    ...firstPage, rows: include ? [products[50]] : [], total: include ? 1 : 0,
  }));
  fetchProductChoices.mockResolvedValue({ ...firstPage, total: 0, rows: [] });
  render(<ProductsTable {...props} products={[products[50]]} />);
  await screen.findByText(/show retired/i, { selector: "p" });
  expect(screen.queryByText("No packages defined")).toBeNull();
  press("Filters");
  await waitFor(() => expect(fetchProductChoices.mock.lastCall).toEqual([expect.anything(), "name", false]));
  press("Close");
  fireEvent.click(retired());
  await screen.findByRole("button", { name: "Reoffer" });
});

it("names the product before retiring it and writes only after confirmation", async () => {
  fetchProductPage.mockResolvedValue(firstPage);
  const setProductActive = vi.fn();
  render(<ProductsTable {...props} setProductActive={setProductActive} />);
  fireEvent.click(await screen.findByRole("button", { name: "Retire" }));
  expect(setProductActive).not.toHaveBeenCalled();
  expect(screen.getAllByText(/Twin/).some(node => !node.closest("table"))).toBe(true);
  press("Keep it");
  expect(screen.queryByRole("button", { name: "Retire package" })).toBeNull();
  expect(setProductActive).not.toHaveBeenCalled();
  press("Retire");
  press("Retire package");
  expect(setProductActive).toHaveBeenCalledOnce();
  expect(setProductActive).toHaveBeenCalledWith(products[0], false);
});

it("uses singular terms when confirming a one-lesson, one-week package", async () => {
  const single = { ...products[0], lesson_count: 1, validity_weeks: 1 };
  fetchProductPage.mockResolvedValue({ ...firstPage, rows: [single] });
  render(<ProductsTable {...props} products={[single]} />);
  fireEvent.click(await screen.findByRole("button", { name: "Retire" }));
  const terms = screen.getByText("Twin", { selector: "strong" }).closest("p")?.textContent;
  expect(terms).toMatch(/1 lesson\b/);
  expect(terms).toMatch(/1 week\b/);
});

it("suggests Show retired when an active-only search finds no matches", async () => {
  fetchProductPage.mockImplementation(async ({ search }) =>
    search ? { ...firstPage, rows: [], total: 0 } : firstPage);
  render(<ProductsTable {...props} />);
  await screen.findByRole("button", { name: "Retire" });
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Former" } });
  await screen.findByText(/show retired/i, { selector: "p" });
  expect(fetchProductPage.mock.lastCall).toEqual([expect.objectContaining({ search: "Former" }), false]);
});

it("keeps the full catalogue readable and filterable without package writes for View", async () => {
  const active = products[0];
  const previous = { ...products[50], name: "Previous", single_child: true };
  const writes = { openProductModal: vi.fn(), setProductSingleChild: vi.fn(), setProductActive: vi.fn() };
  fetchProductPage.mockImplementation(async (_, include) => ({
    ...firstPage, rows: include ? [active, previous] : [active], total: include ? 2 : 1, scopeTotal: 2,
  }));
  fetchProductChoices.mockResolvedValue({ ...firstPage, rows: [{ value: active.id, label: active.name }] });
  render(<ProductsTable {...props} {...writes} canEdit={false} />);
  await screen.findByText("Shared across siblings");
  expect(screen.getByText("12 weeks")).toBeTruthy();
  expect(screen.getByRole("searchbox", { name: "Search packages" })).toBeTruthy();
  fireEvent.click(retired());
  await screen.findByText("One child only");
  expect(screen.getByText("24 weeks")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^(Add package|Change|Retire|Reoffer)$/ })).toBeNull();
  expect(screen.getAllByRole("columnheader")).toHaveLength(8);
  press("Filters");
  fireEvent.click(await screen.findByRole("checkbox", { name: "Twin" }));
  press("Apply");
  await waitFor(() => expect(fetchProductPage.mock.lastCall?.[0].filters).toEqual({ name: [active.id] }));
  for (const write of Object.values(writes)) expect(write).not.toHaveBeenCalled();
});

it.each([
  ["Retire", "Retire this package?"],
  ["Change", "Make it one child only?"],
])("removes the open %s confirmation when edit permission is revoked", async (action, heading) => {
  fetchProductPage.mockResolvedValue(firstPage);
  const writes = { setProductActive: vi.fn(), setProductSingleChild: vi.fn() };
  const { rerender } = render(<ProductsTable {...props} {...writes} />);
  fireEvent.click(await screen.findByRole("button", { name: action }));
  expect(screen.getByRole("heading", { name: heading })).toBeTruthy();
  rerender(<ProductsTable {...props} {...writes} canEdit={false} />);
  expect(screen.queryByRole("heading", { name: heading })).toBeNull();
  expect(screen.queryByRole("button", { name: /^(Retire package|Change)$/ })).toBeNull();
  expect(writes.setProductActive).not.toHaveBeenCalled();
  expect(writes.setProductSingleChild).not.toHaveBeenCalled();
});

it("allows an editor to add a package and confirm a change to sharing", async () => {
  fetchProductPage.mockResolvedValue(firstPage);
  const openProductModal = vi.fn();
  const setProductSingleChild = vi.fn();
  render(<ProductsTable {...props} openProductModal={openProductModal} setProductSingleChild={setProductSingleChild} />);
  await screen.findByRole("button", { name: "Change" });
  press("Add package");
  expect(openProductModal).toHaveBeenCalledOnce();
  press("Change");
  expect(setProductSingleChild).not.toHaveBeenCalled();
  fireEvent.click(screen.getAllByRole("button", { name: "Change" })[1]);
  expect(setProductSingleChild).toHaveBeenCalledWith(products[0], true);
});

it("shows No end date, never the placeholder weeks, in the table and the Retire dialog", async () => {
  const open = { ...product(1), name: "Open", validity_weeks: 37, no_expiry: true };
  fetchProductPage.mockResolvedValue({ offset: 0, total: 1, scopeTotal: 1, revision: "a".repeat(64), rows: [open] });
  render(<ProductsTable canEdit products={[open]} loading={false} busy={false}
    setProductActive={vi.fn()} openProductModal={vi.fn()} />);
  await screen.findByText("No end date");
  press("Retire");
  expect(document.body.textContent?.match(/No end date/g)).toHaveLength(2);
  expect(document.body.textContent).not.toContain("37");
});
