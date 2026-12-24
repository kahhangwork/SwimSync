import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { useDebouncedValue } from "@/components/useDebouncedValue";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { changeCriteria, pageRange } from "@/lib/tablePage";
import { DEFAULT_STATUS_FILTER } from "../constants";
import type { StudentCoverage } from "@/lib/packageCoverage";
import { fetchStudentPage, fetchStudentChoices } from "../dao/studentPage.rpc";
import type { StudentPage, StudentQuery, StudentColumn } from "./studentTableContract";

const initialQuery: StudentQuery = {
  search: "",
  searchField: "student",
  statusFilter: DEFAULT_STATUS_FILTER,
  lowOnly: false,
  unclaimedOnly: false,
  missedOnly: false,
  filters: {},
  sort: { key: "class_sort_key", dir: "asc" },
  offset: 0,
  limit: 50,
};

const ACCESS_REFUSED = "42501";
const emptyRows: StudentPage["rows"] = [];

export function useStudentList(startWithMissed = false) {
  const [query, setQuery] = useState({ ...initialQuery, missedOnly: startWithMissed });
  const [page, setPage] = useState<StudentPage | null>(null);
  const [pending, setPending] = useState(true);
  const [loadedQuery, setLoadedQuery] = useState<StudentQuery>();
  const [loadError, setLoadError] = useState<string | null>(null);
  const debouncedSearch = useDebouncedValue(query.search);
  const waitingForSearch = query.search !== "" && query.search !== debouncedSearch;

  const request = useGuardedLoad(async (isStale, defer: boolean) => {
    setPending(true);
    setLoadError(null);
    if (defer) return;
    try {
      const result = await fetchStudentPage({ ...query, search: query.search.trim() });
      if (isStale()) return;
      const { offset } = pageRange(query, result.total);
      if (offset !== query.offset) {
        setQuery(current => current === query ? { ...current, offset } : current);
        return;
      }
      setLoadedQuery(query);
      setPage(result);
    } catch (error) {
      if (isStale()) return;
      if (query.sort.key === "payment_tag" && error instanceof Error && error.cause === ACCESS_REFUSED) {
        setQuery(current => current === query ? changeCriteria(current, { sort: initialQuery.sort }) : current);
        return;
      }
      setPage(null);
      setLoadError(error instanceof Error && error.message ? error.message : "Could not load students");
    }
    setPending(false);
  });

  const [revision, setRevision] = useState(0);
  const load = useCallback(() => {
    setRevision(n => n + 1);
    return request(false);
  }, [request]);
  const loadChoices = useCallback((key: StudentColumn) => fetchStudentChoices(query, key), [query]);
  const loading = pending && loadedQuery !== query;
  const students = loading ? emptyRows : page?.rows ?? emptyRows;
  const { covMap, codes } = useMemo(() => {
    const covMap = new Map<string, StudentCoverage>();
    const codes = new Map<string, string[]>();
    for (const row of students) {
      if (row.coverage) covMap.set(row.id, row.coverage);
      codes.set(row.id, row.postalCodes);
    }
    return { covMap, codes };
  }, [students]);

  useLayoutEffect(() => {
    void request(waitingForSearch);
  }, [query, waitingForSearch, request]);

  function change(patch: Partial<Omit<StudentQuery, "offset">>) {
    setQuery(current => changeCriteria(current, patch));
  }

  return {
    query,
    students, revision, covMap, codes, loadChoices,
    totals: loading ? null : page?.totals ?? null,
    total: page?.total ?? 0,
    unclaimedCount: page?.unclaimedCount ?? 0,
    missedCount: page?.missedCount ?? 0,
    loading, pending,
    loadError,
    search: query.search,
    setSearch: (search: string) => change({ search }),
    searchField: query.searchField,
    setSearchField: (searchField: StudentQuery["searchField"]) => change({ searchField }),
    statusFilter: query.statusFilter,
    setStatusFilter: (statusFilter: StudentQuery["statusFilter"]) => change({ statusFilter }),
    lowOnly: query.lowOnly,
    setLowOnly: (lowOnly: boolean) => change({ lowOnly }),
    unclaimedOnly: query.unclaimedOnly,
    setUnclaimedOnly: (unclaimedOnly: boolean) => change({ unclaimedOnly }),
    missedOnly: query.missedOnly,
    setMissedOnly: (missedOnly: boolean) => change({ missedOnly }),
    setFilters: (filters: StudentQuery["filters"]) => change({ filters }),
    setSort: (sort: StudentQuery["sort"]) => change({ sort }),
    setOffset: (offset: number) => setQuery(current => ({ ...current, offset })),
    clearAll: () => change({ ...initialQuery, statusFilter: "All", sort: query.sort }),
    load,
  };
}
