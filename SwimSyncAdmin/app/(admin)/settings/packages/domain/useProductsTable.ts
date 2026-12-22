import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useServerTable } from "@/components/useServerTable";
import { fetchProductPage, fetchProductChoices } from "@/app/(admin)/packages/dao/productPage.rpc";
import { validityText } from "@/app/(admin)/packages/domain/validity";
import type { Product, ProductColumn, ProductQuery } from "@/app/(admin)/packages/types";

export function useProductsTable(products: Product[], refreshVersion: number) {
  const [showRetired, setShowRetired] = useState(false);
  const read = useCallback((query: ProductQuery) =>
    fetchProductPage(query, showRetired), [showRetired]);
  const readChoices = useCallback((query: ProductQuery, column: ProductColumn) =>
    fetchProductChoices(query, column, showRetired), [showRetired]);
  const table = useServerTable<Product, ProductColumn, ProductColumn, "name">(
    { search: "", searchField: "name", filters: {}, sort: { key: "name", dir: "asc" }, offset: 0, limit: 50 },
    read, readChoices,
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
        const { lesson_count: lessons } = product;
        label = [label.slice(0, -suffix.length), lessons + (lessons === 1 ? " lesson" : " lessons"),
          validityText(product)].join(" · ");
      }
      counts.set(label, (counts.get(label) ?? 0) + 1);
      return label;
    });
    return rows.map(({ value }, index) => {
      const label = labels[index];
      return { value, label: counts.get(label) === 1 ? label : label + " · " + value };
    });
  }, [products, loadChoices]);

  function toggleRetired() {
    setShowRetired(value => !value);
    table.setOffset(0);
  }

  function clearAll() {
    setShowRetired(false);
    table.clearAll();
  }

  return { ...table, loadChoices: choices, showRetired, toggleRetired, clearAll };
}
