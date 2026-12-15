import { useState, useCallback } from "react";
import { useAppStore } from "@/store/useAppStore";
import {
  coverageByStudent,
  type StudentCoverage,
} from "@/lib/packageCoverage";
import {
  fetchParentHome,
  fetchUpcomingTrials,
  fetchUpcomingMakeups,
  fetchOutstandingInvoices,
  fetchOpenClaims,
} from "../dao/parentHome.repo";
import { fetchPackageCoverage, dismissStudentClaim } from "../dao/parentHome.rpc";
import type { Child, PendingClaim } from "../types";
import {
  totalCredit,
  mapChildren,
  firstBookingByStudent,
  totalOutstandingOf,
} from "./homeRows";

export function useParentHome() {
  const session = useAppStore((s) => s.session);
  const showToast = useAppStore((s) => s.showToast);
  const [children, setChildren] = useState<Child[]>([]);
  const [covMap, setCovMap] = useState<Map<string, StudentCoverage>>(
    new Map()
  );
  const [creditBalance, setCreditBalance] = useState(0);
  const [totalOutstanding, setTotalOutstanding] = useState(0);
  const [loading, setLoading] = useState(true);
  const [claims, setClaims] = useState<PendingClaim[]>([]);

  async function dismissClaim(id: string) {
    setClaims((cs) => cs.filter((c) => c.id !== id));
    await dismissStudentClaim(id);
  }

  const loadData = useCallback(async () => {
    if (!session) return;
    setLoading(true);

    fetchPackageCoverage()
      .then(({ data: cov }) => setCovMap(coverageByStudent(cov ?? [])));

    const { data: parent } = await fetchParentHome(session);

    if (parent) {
      setCreditBalance(totalCredit(parent));

      const mapped: Child[] = mapChildren(parent);

      const ids = mapped.map((c) => c.id);
      if (ids.length > 0) {
        const [{ data: trials }, { data: makeups }] = await Promise.all([
          fetchUpcomingTrials(ids),
          fetchUpcomingMakeups(ids),
        ]);

        const byStudent = firstBookingByStudent(trials, "their class");
        for (const c of mapped) c.trial = byStudent.get(c.id) ?? null;

        const makeupByStudent = firstBookingByStudent(makeups, "another class");
        for (const c of mapped) c.makeup = makeupByStudent.get(c.id) ?? null;
      }

      setChildren(mapped);

      const { data: invoices } = await fetchOutstandingInvoices(parent.id);

      const outstanding = totalOutstandingOf(invoices);
      setTotalOutstanding(outstanding);

      const { data: claims } = await fetchOpenClaims(parent.id);

      setClaims((claims ?? []) as PendingClaim[]);
    }

    setLoading(false);
  }, [session]);

  return {
    session,
    showToast,
    children,
    covMap,
    creditBalance,
    totalOutstanding,
    loading,
    claims,
    dismissClaim,
    loadData,
  };
}
