import { useCallback, useLayoutEffect, useRef, useState, type SetStateAction } from "react";
import { changeCriteria, pageRange } from "@/lib/tablePage";
import { checkServerPage, completeTable, type SearchQuery, type ServerPage, type TableChoice } from "@/lib/tableQuery";
import { exportCompleteCsv, type CsvColumn } from "@/lib/csv";
import { controlledTableSort } from "./Table";
import { useDebouncedValue } from "./useDebouncedValue";

export function useServerTable<Row extends { id: string }, Column extends string, Sort extends string, Field extends string, Summary = never>(
  initial: SearchQuery<Column, Sort, Field>,
  fetchPage: (query: SearchQuery<Column, Sort, Field>) => Promise<ServerPage<Row> & { summary?: Summary }>,
  fetchChoices: (query: SearchQuery<Column, Sort, Field>, column: Column) => Promise<ServerPage<TableChoice>>,
) {
  type Query = typeof initial;
  const [query, setQuery] = useState(initial);
  const [loaded, setLoaded] = useState<{ query: Query; page: ServerPage<Row> & { summary?: Summary } }>();
  const [pending, setPending] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [revision, setRevision] = useState(0);
  const generation = useRef(0);
  const saving = useRef(false);
  const term = useDebouncedValue(query.search);
  const waiting = !!query.search && term !== query.search;
  const reload = useCallback(() => setRevision(n => n + 1), []);

  useLayoutEffect(() => {
    const turn = ++generation.current;
    setPending(true);
    setError(null);
    setExportNotice(null);
    async function read() {
      try {
        const page = await fetchPage(query);
        if (turn !== generation.current) return;
        checkServerPage(page, query.offset, query.limit);
        const { offset } = pageRange(query, page.total);
        if (offset !== query.offset) {
          setQuery({ ...query, offset });
          return;
        }
        setLoaded({ query, page });
      } catch (cause) {
        if (turn !== generation.current) return;
        setLoaded(undefined);
        setError(cause instanceof Error ? cause.message : "Please try again.");
      }
      setPending(false);
    }
    if (!waiting) void read();
    return () => { generation.current++; };
  }, [query, waiting, revision, fetchPage]);

  const page = loaded?.query === query ? loaded.page : undefined;
  const setRows = useCallback((update: SetStateAction<Row[]>) => {
    setLoaded(previous => {
      if (!previous) return previous;
      const rows = typeof update === "function" ? update(previous.page.rows) : update;
      return { ...previous, page: { ...previous.page, rows } };
    });
  }, []);

  function change(patch: Partial<Omit<Query, "offset">>) {
    setQuery(previous => changeCriteria(previous, patch));
  }

  const loadChoices = useCallback((column: Column) => {
    const turn = generation.current;
    return completeTable(
      (offset, limit) => fetchChoices({ ...query, offset, limit }, column),
      item => item.value,
      () => turn === generation.current,
    );
  }, [query, revision, fetchChoices, waiting]);

  async function exportAll(filename: string, columns: CsvColumn<Row>[]) {
    if (!page?.total || pending || saving.current) return;
    saving.current = true;
    setExporting(true);
    setExportNotice(null);
    const turn = generation.current;
    try {
      await exportCompleteCsv(filename, columns,
        (offset, limit) => fetchPage({ ...query, offset, limit }), page,
        () => generation.current === turn);
    } catch {
      setExportNotice(turn === generation.current
        ? "Could not export the complete list. Refresh the list and try again."
        : "Export cancelled because the list changed.");
    } finally {
      saving.current = false;
      setExporting(false);
    }
  }

  return {
    query, page, setRows, change, reload, pending, loading: pending && !page, error,
    total: loaded?.page.total ?? 0,
    sort: controlledTableSort<Row, Sort>(query.sort, sort => change({ sort })),
    setOffset: (offset: number) => setQuery(previous => ({ ...previous, offset })),
    setFilters: (filters: Query["filters"]) => change({ filters }),
    clearAll: () => setQuery({ ...initial, sort: query.sort }),
    loadChoices, exportAll, exporting, exportNotice,
  };
}
