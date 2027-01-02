import { expect, it, vi } from "vitest";
import { fetchProductPage, fetchProductChoices, loadAllProducts } from "./productPage.rpc";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase", () => ({ supabase: { rpc } }));
const query = {
  search: "%_", searchField: "name" as const, sort: { key: "price" as const, dir: "desc" as const },
  filters: { category_name: [null] }, offset: 0, limit: 50,
};
const product = (n: number) => ({
  id: "00000000-0000-0000-0000-" + String(n).padStart(12, "0"), name: "Twin",
  lesson_count: 10, validity_weeks: 12, no_expiry: false, rate_per_lesson: 10, category_id: null,
  category_name: null, single_child: false, is_active: false, holder_count: 0,
});
const page = { offset: 0, total: 1, scopeTotal: 1, revision: "a".repeat(64), rows: [product(1)] };

it("passes literal search, sort and filters to both requests, including retired products", async () => {
  const choices = { ...page, rows: [{ value: null, label: "All classes" }] };
  rpc.mockResolvedValueOnce({ data: page }).mockResolvedValueOnce({ data: choices });
  expect(await fetchProductPage(query)).toEqual(page);
  expect(rpc).toHaveBeenLastCalledWith("package_product_table", {
    p_query: query, p_column: "", p_show_retired: true,
  });
  expect(await fetchProductChoices(query, "category_name")).toEqual(choices);
  expect(rpc).toHaveBeenLastCalledWith("package_product_table", {
    p_query: query, p_column: "category_name", p_show_retired: true,
  });
});

it.each([{ id: "" }, { is_active: null }, { rate_per_lesson: "10" }, { holder_count: -1 }, { no_expiry: undefined }])(
  "rejects malformed products %j", async patch => {
    rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ ...product(1), ...patch }] } });
    await expect(fetchProductPage(query)).rejects.toThrow();
  });

const rows = Array.from({ length: 1001 }, (_, n) => product(n + 1));
const first = { ...page, rows: rows.slice(0, 1000), total: 1001, scopeTotal: 1001 };
const last = { ...first, rows: rows.slice(1000), offset: 1000 };

it("keeps the full catalogue available to forms", async () => {
  rpc.mockResolvedValueOnce({ data: first }).mockResolvedValueOnce({ data: last });
  expect(await loadAllProducts()).toEqual(rows);
});

it.each([{ error: { message: "revoked" } }, { data: { ...last, rows: [] } },
  { data: { ...last, revision: "b".repeat(64) } }])("never returns a partial catalogue", async response => {
  rpc.mockResolvedValueOnce({ data: first }).mockResolvedValueOnce(response);
  await expect(loadAllProducts()).rejects.toThrow();
});

it("accepts the No end date choice only for validity", async () => {
  const choices = { ...page, rows: [{ value: "no_expiry", label: "No end date" }] };
  rpc.mockResolvedValueOnce({ data: choices }).mockResolvedValueOnce({ data: choices });
  expect(await fetchProductChoices(query, "validity_weeks")).toEqual(choices);
  await expect(fetchProductChoices(query, "lesson_count")).rejects.toThrow();
});
