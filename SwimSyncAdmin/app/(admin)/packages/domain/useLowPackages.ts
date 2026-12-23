import { useEffect, useMemo, useState } from "react";
import { coverageByStudent, type StudentCoverage } from "@/lib/packageCoverage";
import { loadLowCoverage } from "../dao/lowPackages.rpc";
import type { Purchase } from "../types";

type ChildCoverage = StudentCoverage & { studentId: string };
type Loaded = { rows: Purchase[]; coverage: ChildCoverage[] | null };

const NO_ROWS: Purchase[] = [];

export function isLow(p: Purchase, coverage: ChildCoverage[]): boolean {
  if (p.status !== "active") return false;
  return coverage.some((c) => c.low && (c.packageId
    ? c.packageId === p.id
    : c.parentId === p.parent_id && (!p.student_id || p.student_id === c.studentId)));
}

async function read(parentIds: string[]): Promise<ChildCoverage[] | null> {
  try {
    const { data, error } = await loadLowCoverage(parentIds);
    return error ? null : [...coverageByStudent(data)].map(([studentId, c]) => ({ ...c, studentId }));
  } catch {
    return null;
  }
}

export function useLowPackages(pageRows: Purchase[] | undefined) {
  const rows = pageRows ?? NO_ROWS;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const parentIds = useMemo(
    () => [...new Set(rows.filter((p) => p.status === "active").map((p) => p.parent_id))], [rows]
  );

  useEffect(() => {
    if (!parentIds.length) return;
    let live = true;
    void read(parentIds).then((coverage) => { if (live) setLoaded({ rows, coverage }); });
    return () => { live = false; };
  }, [parentIds, rows]);

  const current = loaded?.rows === rows ? loaded : null;
  return {
    failed: !!current && !current.coverage,
    low: (p: Purchase) => !!current?.coverage && isLow(p, current.coverage),
  };
}
