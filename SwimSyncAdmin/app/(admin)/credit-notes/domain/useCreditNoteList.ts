import { useEffect, useState } from "react";
import { exportCsv } from "@/lib/csv";
import { todayInSg } from "@/lib/lessonDates";
import { coverageByStudent, type StudentCoverage } from "@/lib/packageCoverage";
import { useTableSort } from "@/components/Table";
import { useDebouncedValue } from "@/components/useDebouncedValue";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { ROW_LIMIT } from "../constants";
import * as repo from "../dao/creditNotes.repo";
import * as rpc from "../dao/creditNotes.rpc";
import type { CreditNoteRow, SearchField, Viewer } from "../types";
import {
  CREDIT_NOTE_CSV_COLUMNS,
  creditNoteStatusLabel,
  toCreditNoteRow,
} from "./creditNoteRows";

export function useCreditNoteList() {
  const [notes, setNotes] = useState<CreditNoteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [searchField, setSearchField] = useState<SearchField>("student");
  const debouncedSearch = useDebouncedValue(search);
  const [capped, setCapped] = useState(false);
  const [total, setTotal] = useState<number | undefined>(undefined);
  const [statusFilter, setStatusFilter] = useState("All");
  const [covMap, setCovMap] = useState<Map<string, StudentCoverage>>(
    new Map()
  );
  const [viewer, setViewer] = useState<Viewer>(
    { role: null, tenantId: null, adminDisabled: true }
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  useEffect(() => {
    rpc
      .studentPackageCoverage()
      .then(({ data: cov }) => setCovMap(coverageByStudent(cov ?? [])));
    (async () => {
      const { data: auth } = await repo.getAuthUser();
      if (auth?.user) {
        const { data: profile } = await repo.loadViewerProfile(auth.user.id);
        setViewer({
          role: profile?.role ?? null,
          tenantId: profile?.tenant_id ?? null,
          adminDisabled: profile?.admin_disabled_at != null,
        });
      }
    })();
  }, []);

  const loadNotes = useGuardedLoad(async (isStale) => {
    const term = search.trim();

    const [{ data, error }, counted] = await Promise.all([repo.loadNotes(term, searchField), repo.countNotes()]);
    if (isStale()) return;
    setTotal(error || counted.error ? undefined : counted.count ?? undefined);

    if (error) {
      setLoadError(`Could not load credit notes: ${error.message}`);
      setLoading(false);
      return;
    }
    setLoadError(null);
    setCapped((data ?? []).length >= ROW_LIMIT);

    setNotes((data ?? []).map(toCreditNoteRow));
    setLoading(false);
  });

  useEffect(() => {
    void loadNotes();
  }, [debouncedSearch, searchField]);

  const filtered = notes.filter((cn) => {
    const label = creditNoteStatusLabel(cn.status);
    return statusFilter === "All" || label === statusFilter;
  });

  const sort = useTableSort<CreditNoteRow>({
    key: "created_at",
    dir: "desc",
    accessors: {
      status: (cn) => creditNoteStatusLabel(cn.status),
    },
  });
  const visible = sort.apply(filtered);

  function handleExportCsv() {
    const res = exportCsv(
      `credit-notes-${todayInSg()}.csv`,
      visible,
      CREDIT_NOTE_CSV_COLUMNS,
      { sourceCount: notes.length },
    );
    setExportNotice(
      res.ok
        ? null
        : `Too many credit notes to export at once (the list is capped at ${res.cap}). ` +
            `Narrow it with the status filter or search, then export again.`,
    );
  }

  return {
    notes,
    setNotes,
    loading,
    search, setSearch,
    total,
    searchField, setSearchField,
    capped,
    statusFilter, setStatusFilter,
    covMap,
    viewer,
    loadError,
    exportNotice,
    sort,
    visible,
    handleExportCsv,
  };
}
