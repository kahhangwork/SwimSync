import { useEffect, useState } from "react";
import { todayInSg } from "@/lib/lessonDates";
import { coverageByStudent, type StudentCoverage } from "@/lib/packageCoverage";
import { useServerTable } from "@/components/useServerTable";
import * as repo from "../dao/creditNotes.repo";
import * as rpc from "../dao/creditNotes.rpc";
import type { CreditNoteRow, NoteQuery, SearchField, Viewer } from "../types";
import { CREDIT_NOTE_CSV_COLUMNS } from "./creditNoteRows";

const initial: NoteQuery = {
  search: "", searchField: "student", filters: {}, sort: { key: "created_at", dir: "desc" },
  offset: 0, limit: 50,
};
const empty: CreditNoteRow[] = [];

export function useCreditNoteList(packages = false) {
  const table = useServerTable(initial, rpc.fetchNotes, rpc.fetchNoteChoices);
  const { query, page, change } = table;
  const visible = page?.rows ?? empty;
  const statuses = query.filters.status ?? [];
  const statusFilter = !statuses.length ? "All" : statuses.length === 1 ? statuses[0] ?? "" : "";
  const [covMap, setCovMap] = useState<Map<string, StudentCoverage>>(new Map());
  const [viewer, setViewer] = useState<Viewer>(
    { role: null, tenantId: null, adminDisabled: true }
  );
  useEffect(() => {
    let stopped = false;
    setCovMap(new Map());
    if (!packages || !visible.length) return;
    async function read() {
      const { data, error } = await rpc.studentPackageCoverage([...new Set(visible.map(row => row.student_id))]);
      if (!stopped && !error) setCovMap(coverageByStudent(data));
    }
    read().catch(() => { if (!stopped) setCovMap(new Map()); });
    return () => { stopped = true; };
  }, [packages, visible]);

  useEffect(() => {
    let stopped = false;
    async function read() {
      const { data: auth } = await repo.getAuthUser();
      if (!auth?.user) return;
      const { data: profile } = await repo.loadViewerProfile(auth.user.id);
      if (!stopped) setViewer({
        role: profile?.role ?? null,
        tenantId: profile?.tenant_id ?? null,
        adminDisabled: profile?.admin_disabled_at != null,
      });
    }
    read().catch(() => {
      if (!stopped) setViewer({ role: null, tenantId: null, adminDisabled: true });
    });
    return () => { stopped = true; };
  }, []);

  return {
    ...table, visible, viewer, covMap, statusFilter,
    search: query.search, setSearch: (search: string) => change({ search }),
    searchField: query.searchField, setSearchField: (searchField: SearchField) => change({ searchField }),
    setStatusFilter(value: string) {
      const filters = { ...query.filters };
      if (value === "All") delete filters.status;
      else filters.status = [value];
      change({ filters });
    },
    handleExportCsv: () => table.exportAll(`credit-notes-${todayInSg()}.csv`, CREDIT_NOTE_CSV_COLUMNS),
  };
}
