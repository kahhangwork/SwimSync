import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useServerTable } from "@/components/useServerTable";
import { fetchPurchaseChoices, fetchPurchasePage } from "../dao/purchasePage.rpc";
import type { PurchaseColumn, PurchasePanel, PurchaseQuery, PurchaseRecord, PurchaseSummary } from "../types";

export function usePurchaseTable(panel: PurchasePanel, refreshVersion: number) {
  const [showSuperseded, setShowSuperseded] = useState(false);
  const read = useCallback((query: PurchaseQuery) =>
    fetchPurchasePage(query, panel, showSuperseded), [panel, showSuperseded]);
  const choices = useCallback((query: PurchaseQuery, column: PurchaseColumn) =>
    fetchPurchaseChoices(query, column, panel, showSuperseded), [panel, showSuperseded]);
  const table = useServerTable<PurchaseRecord, PurchaseColumn, PurchaseColumn, "all", PurchaseSummary>(
    {
      search: "", searchField: "all", filters: {}, offset: 0, limit: 50,
      sort: { key: panel === "held" ? "parent_name" : "requested_at", dir: "asc" },
    },
    read, choices,
  );
  const { reload } = table;
  const previousVersion = useRef(refreshVersion);
  useLayoutEffect(() => {
    if (previousVersion.current !== refreshVersion) reload();
    previousVersion.current = refreshVersion;
  }, [refreshVersion, reload]);

  function toggleSuperseded() {
    if (panel !== "pending") return;
    setShowSuperseded(previous => !previous);
    table.setOffset(0);
  }

  function clearAll() {
    setShowSuperseded(false);
    table.clearAll();
  }

  return { ...table, showSuperseded, toggleSuperseded, clearAll };
}
