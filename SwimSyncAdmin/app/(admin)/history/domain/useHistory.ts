import { useCallback, useState } from "react";
import { useServerTable } from "@/components/useServerTable";
import { fetchHistoryChoices, fetchHistoryPage } from "../dao/history.repo";
import { fetchNames } from "../dao/names.repo";
import { nameIds } from "./auditNames";
import { whatLabel } from "./historyRows";
import type { AuditNames, AuditRow, HistoryColumn, HistoryQuery, HistoryScope } from "../types";

const defaults: HistoryScope = { entityFilter: "All", dateFrom: "", dateTo: "" };
const initial: HistoryQuery = {
  search: "", searchField: "all", filters: {}, sort: { key: "created_at", dir: "desc" }, offset: 0, limit: 50,
};

export function useHistory() {
  const [scope, setScope] = useState(defaults);
  const invalidRange = [scope.dateFrom, scope.dateTo].some(value => value !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(value)) ||
    (!!scope.dateTo && scope.dateFrom > scope.dateTo);
  const read = useCallback(async (query: HistoryQuery) => {
    if (invalidRange) throw new Error("Invalid date range.");
    const page = await fetchHistoryPage(query, scope);
    return { ...page, summary: await fetchNames(nameIds(page.rows)) };
  }, [scope, invalidRange]);
  const choices = useCallback(async (query: HistoryQuery, column: HistoryColumn) => {
    const found = await fetchHistoryChoices(query, column, scope);
    return column === "what" ? { ...found, rows: found.rows.map(row => ({ ...row, label: whatLabel(row.label) })) } : found;
  }, [scope]);
  const table = useServerTable<AuditRow, HistoryColumn, HistoryColumn, "all", AuditNames>(initial, read, choices);
  const { query, pending, error, page } = table;
  const anyFilter = scope.entityFilter !== "All" || !!scope.dateFrom || !!scope.dateTo ||
    !!query.search.trim() || Object.keys(query.filters).length > 0;

  function change(patch: Partial<HistoryScope>) {
    setScope(current => ({ ...current, ...patch }));
    table.setOffset(0);
  }

  function clearFilters() {
    setScope(defaults);
    table.clearAll();
  }

  return {
    ...scope,
    invalidRange,
    table,
    rows: pending || error !== null ? [] : page?.rows ?? [],
    names: page?.summary,
    anyFilter,
    clearFilters,
    setEntityFilter: (entityFilter: string) => change({ entityFilter }),
    setDateFrom: (dateFrom: string) => change({ dateFrom }),
    setDateTo: (dateTo: string) => change({ dateTo }),
  };
}
