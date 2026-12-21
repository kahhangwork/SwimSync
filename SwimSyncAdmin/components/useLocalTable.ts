"use client";

import { useCallback, useMemo, useState } from "react";
import { controlledTableSort } from "./Table";
import { changeCriteria, pageRange } from "@/lib/tablePage";
import type { TableQuery, TableChoice } from "@/lib/tableQuery";
import { compareValues, sortRows, type SortValue } from "@/lib/tableSort";

export type LocalColumn<Row, Key extends string> = {
  key: Key;
  label: string;
  text: (row: Row) => string | null;
  value?: (row: Row) => string | null;
  search?: (row: Row, term: string) => boolean;
  sort?: (row: Row) => SortValue;
};

export function useLocalTable<Row, Key extends string>(
  rows: readonly Row[],
  columns: readonly LocalColumn<Row, Key>[],
  identity: (row: Row) => string,
  initialSort: TableQuery<Key, Key>["sort"],
) {
  type Criteria = TableQuery<Key, Key> & { search: string };
  const [query, setQuery] = useState<Criteria>({
    filters: {}, sort: initialSort, offset: 0, limit: 50, search: "",
  });
  const { search, filters, limit, sort } = query;
  const change = (patch: Partial<Omit<Criteria, "offset">>) =>
    setQuery(current => changeCriteria(current, patch));
  const term = search.trim().toLowerCase();
  const narrowed = !!term || columns.some(c => filters[c.key]?.length);
  const matches = useCallback((skip?: Key) => rows.filter(row =>
    (!term || columns.some(c => c.search?.(row, term) ?? c.text(row)?.toLowerCase().includes(term))) &&
    columns.every(c => {
      const selected = filters[c.key];
      return c.key === skip || !selected?.length || selected.includes((c.value ?? c.text)(row));
    })), [columns, filters, rows, term]);
  const loadChoices = useCallback(async (key: Key) => {
    const col = columns.find(c => c.key === key);
    if (!col) throw new Error("Unknown column");
    const choices = new Map<string | null, TableChoice>();
    for (const row of matches(key)) {
      const value = (col.value ?? col.text)(row);
      choices.set(value, { value, label: col.text(row) || "(Blank)" });
    }
    return [...choices.values()].sort((a, b) => compareValues(a.label, b.label));
  }, [columns, matches]);
  const ordered = useMemo(() => {
    const column = columns.find(c => c.key === sort.key);
    if (!column) throw new Error("Unknown sort");
    const stable = matches().sort((a, b) => identity(a).localeCompare(identity(b)));
    return sortRows(stable, column.sort ?? column.text, sort.dir);
  }, [columns, matches, identity, sort]);
  const { offset, to, total } = pageRange(query, ordered.length);
  return {
    visible: ordered.slice(offset, to), total, narrowed,
    search, onSearch: (value: string) => change({ search: value }),
    sort: controlledTableSort<Row, Key>(sort, next => change({ sort: next })),
    filterProps: {
      columns, filters, narrowed, loadChoices,
      onChange: (next: Criteria["filters"]) => change({ filters: next }),
      onClear: () => change({ filters: {}, search: "" }),
    },
    pager: { offset, limit, total, onOffset: (value: number) => setQuery(q => ({ ...q, offset: value })) },
  };
}
