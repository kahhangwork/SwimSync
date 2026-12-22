import { supabase } from "@/lib/supabase";
import { checkServerPage, completeTable, type ServerPage, type TableChoice } from "@/lib/tableQuery";
import type { Product, ProductColumn, ProductQuery } from "../types";

function uuid(value: unknown) {
  return typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
}

function validProduct(row: Product) {
  return !!row && uuid(row.id) && typeof row.name === "string" &&
    (row.category_id === null ? row.category_name === null
      : uuid(row.category_id) && typeof row.category_name === "string") &&
    Number.isSafeInteger(row.lesson_count) && row.lesson_count > 0 &&
    Number.isFinite(row.rate_per_lesson) && row.rate_per_lesson > 0 &&
    Number.isSafeInteger(row.validity_weeks) && row.validity_weeks > 0 &&
    Number.isSafeInteger(row.holder_count) && row.holder_count >= 0 &&
    typeof row.no_expiry === "boolean" && typeof row.is_active === "boolean" && typeof row.single_child === "boolean";
}

function validChoice(row: TableChoice, column: ProductColumn) {
  if (!row || typeof row.label !== "string") return false;
  const { value } = row;
  if (column === "name") return uuid(value);
  if (column === "category_name") return value === null || uuid(value);
  if (column === "kind") return value === "single" || value === "shared";
  if (column === "validity_weeks" && value === "no_expiry") return true;
  if (typeof value !== "string" || !/^\d+(\.\d+)?$/.test(value)) return false;
  const number = Number(value);
  if (column === "price" || column === "rate_per_lesson") return Number.isFinite(number) && number > 0;
  return Number.isSafeInteger(number) && number >= (column === "holder_count" ? 0 : 1);
}

async function fetchPage<Row>(
  query: ProductQuery, column: ProductColumn | "", showRetired: boolean,
  valid: (row: Row) => boolean, identity: (row: Row) => string | null,
) {
  const { data, error } = await supabase.rpc("package_product_table", {
    p_query: query, p_column: column, p_show_retired: showRetired,
  });
  if (error) throw new Error(error.message);
  const page = data as ServerPage<Row>;
  checkServerPage(page, query.offset, query.limit);
  if (!/^[a-f0-9]{64}$/.test(page.revision) || page.total > page.scopeTotal ||
    !page.rows.every(valid) || new Set(page.rows.map(identity)).size !== page.rows.length) {
    throw new Error("Incomplete package catalogue response");
  }
  return page;
}

export function fetchProductPage(query: ProductQuery, showRetired = true): Promise<ServerPage<Product>> {
  return fetchPage(query, "", showRetired, validProduct, row => row.id);
}

export function fetchProductChoices(
  query: ProductQuery, column: ProductColumn, showRetired = true,
): Promise<ServerPage<TableChoice>> {
  return fetchPage<TableChoice>(query, column, showRetired, row => validChoice(row, column), row => row.value);
}

export function loadAllProducts(): Promise<Product[]> {
  return completeTable<Product>(async (offset, limit) => {
    const page = await fetchProductPage({
      search: "", searchField: "name", filters: {}, sort: { key: "name", dir: "asc" }, offset, limit,
    });
    if (page.total !== page.scopeTotal) throw new Error("Incomplete package catalogue response");
    return page;
  }, row => row.id, () => true);
}
