
import { useEffect, useState } from "react";
import * as repo from "../dao/students.repo";
import type { StudentRow } from "../types";

export type ReferralSummary = { referred: boolean; brought: number };

export function useActionsDrawer() {
  const [drawerFor, setDrawerFor] = useState<StudentRow | null>(null);
  const [drawerReferral, setDrawerReferral] = useState<ReferralSummary | null>(null);

  useEffect(() => {
    const pid = drawerFor?.parent_id;
    if (!pid) {
      setDrawerReferral(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const [refereeRes, referrerRes] = await Promise.all([
        repo.countReferredBy(pid),
        repo.countConvertedReferrals(pid),
      ]);
      if (cancelled) return;
      setDrawerReferral({
        referred: (refereeRes.count ?? 0) > 0,
        brought: referrerRes.count ?? 0,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [drawerFor?.parent_id]);

  return {
    drawerFor,
    drawerReferral,
    open: (student: StudentRow) => setDrawerFor(student),
    close: () => setDrawerFor(null),
  };
}

export type ActionsDrawerState = ReturnType<typeof useActionsDrawer>;
