import { useEffect, useMemo, useState } from "react";
import { sortRows } from "@/lib/tableSort";
import { fetchStudentPage } from "../dao/studentPage.rpc";
import type { StudentQuery } from "./studentTableContract";
import type { StudentRow } from "../types";

function mergeOrder(rows: StudentRow[]) {
  return sortRows(sortRows(rows, row => row.id, "asc"), row => row.full_name, "asc");
}

type Candidates = {
  key: string;
  rows: StudentRow[];
  failed: boolean;
};

export function useMergeCandidates(
  enabled: boolean,
  query: StudentQuery,
  rows: StudentRow[],
  total: number,
  ready: boolean,
  revision: number,
) {
  const [saved, setSaved] = useState<Candidates | null>(null);
  const key = JSON.stringify([query.searchField, query.search, revision]);
  const complete = (query.statusFilter === "Active" || query.statusFilter === "All")
    && !query.lowOnly && !query.unclaimedOnly && !query.missedOnly && !Object.keys(query.filters).length && rows.length === total;
  const ordered = useMemo(() => complete && enabled
    ? mergeOrder(rows)
    : [], [complete, enabled, rows]);
  useEffect(() => {
    if (!enabled || !ready || complete || saved?.key === key) return;
    let cancelled = false;
    async function collect() {
      const found: StudentRow[] = [];
      const ids = new Set<string>();
      let count: number | undefined;
      do {
        const page = await fetchStudentPage({
          ...query, filters: {}, statusFilter: "Active", lowOnly: false, unclaimedOnly: false, missedOnly: false,
          sort: { key: "full_name", dir: "asc" }, offset: found.length, limit: 1000,
        });
        if (cancelled) return;
        count ??= page.total;
        if (page.total !== count) throw new Error("Roster changed");
        for (const row of page.rows) {
          if (ids.has(row.id)) throw new Error("Roster changed");
          ids.add(row.id);
          found.push(row);
        }
      } while (found.length < count);
      setSaved({ rows: mergeOrder(found), key, failed: false });
    }
    collect().catch(() => {
      if (!cancelled) setSaved({ rows: [], key, failed: true });
    });
    return () => { cancelled = true; };
  }, [enabled, ready, complete, saved, key, query]);

  if (!enabled || !ready) return { rows: [], failed: false };
  if (complete) return { rows: ordered, failed: false };
  return saved?.key === key ? saved : { rows: [], failed: false };
}
