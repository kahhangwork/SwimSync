import { onCountChange } from "@/lib/countChanges";
import { useEffect, useState } from "react";
import { confirmIndividualPayment, coverageEnabled, holidayReviewYear, loadCoverageFamilies } from "../dao/coverage";
import type { CoverageFamily, Gap, Waiting } from "../types";
import type { DashboardAccess } from "./useDashboardAccess";

type Loaded = {
  scope: string;
  coverageTick?: number;
  families?: CoverageFamily[] | null;
  year?: number | null;
};

export function useCoverage({ tenantId, canFollowUp, canReviewHolidays }: DashboardAccess, tick: number, refresh: () => void) {
  const scope = [tenantId, canFollowUp, canReviewHolidays].join("/");
  const [loaded, setLoaded] = useState<Loaded>({ scope });
  useEffect(() => {
    setLoaded(previous => ({ scope, families: previous.scope === scope ? previous.families : undefined }));
    if (!tenantId || !(canFollowUp || canReviewHolidays)) return;
    let stale = false;
    function update(change: Partial<Loaded>) {
      if (!stale) setLoaded(previous => ({
        ...previous, ...change, coverageTick: "families" in change ? tick : previous.coverageTick,
      }));
    }
    async function load(school: string) {
      try {
        const enabled = await coverageEnabled();
        if (stale) return;
        if (!enabled) return update({ families: [], year: 0 });
        if (canFollowUp) {
          loadCoverageFamilies(school).then(families => update({ families }), () => update({ families: null }));
        }
        if (canReviewHolidays) {
          holidayReviewYear(school).then(year => update({ year: year ?? 0 }), () => update({ year: null }));
        }
      } catch {
        update({ families: null, year: null });
      }
    }
    void load(tenantId);
    return () => { stale = true; };
  }, [scope, tick, tenantId, canFollowUp, canReviewHolidays]);

  const families = loaded.scope === scope && canFollowUp ? loaded.families : undefined;
  const year = loaded.scope === scope && canReviewHolidays ? loaded.year : undefined;
  const waiting: { coverage?: Waiting; holidays?: Waiting } = {};
  const checking: ("coverage" | "holidays")[] = [];
  if (tenantId && canFollowUp) {
    if (families === undefined || loaded.coverageTick !== tick) checking.push("coverage");
    waiting.coverage = families ? { count: families.length, names: [] } : null;
  }
  if (tenantId && canReviewHolidays) {
    if (year === undefined) checking.push("holidays");
    waiting.holidays = year == null ? null : { count: year ? 1 : 0, names: [String(year)] };
  }

  async function save(gap: Gap) {
    if (!tenantId || loaded.coverageTick !== tick || !families?.some(family => family.gaps.includes(gap))) {
      throw new Error("Reload Home.");
    }
    await confirmIndividualPayment(tenantId, gap);
    refresh();
  }

  return { waiting, checking, families: families ?? [], save };
}

export type Coverage = ReturnType<typeof useCoverage>;

export function useCoverageRefresh() {
  const [changes, setChanges] = useState(0);
  useEffect(() => onCountChange(() => setChanges(n => n + 1)), []);
  return { changes, refresh: () => setChanges(n => Math.max(n, changes + 1)) };
}
