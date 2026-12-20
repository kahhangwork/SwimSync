import { useCallback, useLayoutEffect, useRef } from "react";
import { useServerTable } from "@/components/useServerTable";
import { fetchProductPage, fetchProductChoices } from "../dao/productPage.rpc";
import type { Product, ProductColumn } from "../types";

export function useProductsTable(products: Product[], refreshVersion: number) {
  const table = useServerTable<Product, ProductColumn, ProductColumn, "name">(
    { search: "", searchField: "name", filters: {}, sort: { key: "name", dir: "asc" }, offset: 0, limit: 50 },
    fetchProductPage,
    fetchProductChoices,
  );
  const { reload, loadChoices } = table;
  const previousVersion = useRef(refreshVersion);
  useLayoutEffect(() => {
    if (previousVersion.current !== refreshVersion) reload();
    previousVersion.current = refreshVersion;
  }, [refreshVersion, reload]);

  const choices = useCallback(async (column: ProductColumn) => {
    const rows = await loadChoices(column);
    if (column !== "name") return rows;
    const byId = new Map(products.map(product => [product.id, product]));
    const counts = new Map<string, number>();
    const labels = rows.map(({ value, label }) => {
      const product = value && byId.get(value);
      const suffix = " · " + value;
      if (product && label.endsWith(suffix)) {
        const { lesson_count: lessons, validity_weeks: weeks } = product;
        label = [label.slice(0, -suffix.length), lessons + (lessons === 1 ? " lesson" : " lessons"),
          weeks + (weeks === 1 ? " week" : " weeks")].join(" · ");
      }
      counts.set(label, (counts.get(label) ?? 0) + 1);
      return label;
    });
    return rows.map(({ value }, index) => {
      const label = labels[index];
      return { value, label: counts.get(label) === 1 ? label : label + " · " + value };
    });
  }, [products, loadChoices]);

  return { ...table, loadChoices: choices };
}
