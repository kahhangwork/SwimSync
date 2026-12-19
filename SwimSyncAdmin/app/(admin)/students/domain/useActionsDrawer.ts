import { useEffect, useState } from "react";
import * as repo from "../dao/students.repo";
import type { StudentRow } from "../types";

export type ReferralSummary = { referred: boolean; brought: number };

export function useActionsDrawer(allowed = true) {
  const [drawerFor, setDrawerFor] = useState<StudentRow | null>(null);
  const [drawerReferral, setDrawerReferral] = useState<ReferralSummary | null>(null);

  useEffect(() => {
    const pid = drawerFor?.parent_id;
    if (!allowed || !pid) {
      setDrawerReferral(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const [refereeRes, referrerRes] = await Promise.all([
        repo.countReferredBy(pid),
        repo.countConvertedReferrals(pid),
      ]);
      if (cancelled || refereeRes.error || referrerRes.error) return;
      setDrawerReferral({
        referred: (refereeRes.count ?? 0) > 0,
        brought: referrerRes.count ?? 0,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [drawerFor?.parent_id, allowed]);

  return {
    drawerFor,
    drawerReferral,
    open: (student: StudentRow) => {
      setDrawerReferral(null);
      setDrawerFor(student);
    },
    close: () => setDrawerFor(null),
  };
}

export type ActionsDrawerState = ReturnType<typeof useActionsDrawer>;
