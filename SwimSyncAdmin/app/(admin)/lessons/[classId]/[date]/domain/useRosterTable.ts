import { useCallback, useMemo, useState } from "react";
import { controlledTableSort } from "@/components/Table";
import { changeCriteria, pageRange } from "@/lib/tablePage";
import type { SearchQuery } from "@/lib/tableQuery";
import { compareValues, sortRows } from "@/lib/tableSort";
import { STATUS_LABEL } from "./lessonMarking";
import type { RosterRow } from "../types";

type Column = "studentId" | "status";
type Query = SearchQuery<Column, Column, "all">;
const initial: Query = {
  search: "", searchField: "all", filters: {}, sort: { key: "studentId", dir: "asc" }, offset: 0, limit: 50,
};
const kindLabel = { enrolled: "Enrolled", trial: "Trial", makeup: "Make-up" };
const status = (row: RosterRow) => row.prev === null ? "Unmarked" : STATUS_LABEL[row.prev];

export function useRosterTable(roster: RosterRow[]) {
  const [query, setQuery] = useState(initial);
  const { filters, sort, search, limit } = query;
  const term = search.trim().toLowerCase();
  const narrowed = !!term || !!filters.studentId?.length || !!filters.status?.length;
  const change = (patch: Partial<Omit<Query, "offset">>) =>
    setQuery(current => changeCriteria(current, patch));
  const labels = useMemo(() => {
    const totals = new Map<string, number>();
    for (const row of roster) totals.set(row.name, (totals.get(row.name) ?? 0) + 1);
    const counts = new Map<string, number>();
    return new Map([...roster].sort((a, b) => a.studentId.localeCompare(b.studentId)).map(row => {
      const n = (counts.get(row.name) ?? 0) + 1;
      counts.set(row.name, n);
      return [row.studentId, totals.get(row.name) === 1 ? row.name : `${row.name} · ${kindLabel[row.kind]} · #${n}`];
    }));
  }, [roster]);

  const matches = useCallback((skip?: Column) => roster.filter(row => {
    if (skip !== "studentId" && filters.studentId?.length && !filters.studentId.includes(row.studentId)) return false;
    if (skip !== "status" && filters.status?.length && !filters.status.includes(row.prev)) return false;
    return [labels.get(row.studentId) ?? row.name, kindLabel[row.kind], status(row)].some(text => text.toLowerCase().includes(term));
  }), [filters, labels, roster, term]);

  const choices = useCallback(async (key: Column) => {
    const rows = matches(key);
    if (key === "status") {
      const statuses = new Map(rows.map(row => [row.prev, status(row)]));
      return [...statuses].map(([value, label]) => ({ value, label })).sort((a, b) => compareValues(a.label, b.label));
    }
    return rows.map(({ studentId, name }) => ({
      value: studentId,
      label: labels.get(studentId) ?? name,
    })).sort((a, b) => compareValues(a.label, b.label));
  }, [matches, labels]);

  const ordered = useMemo(() => {
    const rows = matches().sort((a, b) => a.studentId.localeCompare(b.studentId));
    return sortRows(rows, sort.key === "studentId" ? row => row.name : status, sort.dir);
  }, [matches, sort]);
  const { offset, to } = pageRange(query, ordered.length);
  const visible = ordered.slice(offset, to);
  return {
    labels, visible, narrowed, total: ordered.length,
    search, onSearch: (value: string) => change({ search: value }),
    sort: controlledTableSort<RosterRow, Column>(sort, next => change({ sort: next })),
    filterProps: {
      filters, narrowed, loadChoices: choices,
      onChange: (value: Query["filters"]) => change({ filters: value }),
      onClear: () => setQuery({ ...initial, sort }),
    },
    pager: {
      offset, limit, total: ordered.length,
      onOffset: (value: number) => setQuery(current => ({ ...current, offset: value })),
    },
  };
}
