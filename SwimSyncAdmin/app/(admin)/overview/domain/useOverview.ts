import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { useServerTable } from "@/components/useServerTable";
import { todayInSg } from "@/lib/lessonDates";
import { familyLessonsBought } from "@/lib/packageSizes";
import { usePackageSizes } from "@/lib/packageSizes.hook";
import { can } from "@/lib/permissions";
import type { OverviewColumn, OverviewQuery, OverviewRow, OverviewSummary, Show } from "../types";
import { fetchOverviewChoices, fetchOverviewPage } from "../dao/overview.repo";

const initial: OverviewQuery = {
  search: "", searchField: "all", filters: {}, sort: { key: "parent_name", dir: "asc" }, offset: 0, limit: 50,
};

const refused = (error: unknown) => error instanceof Error && "code" in error && error.code === "42501";
const needsPackages = (query: OverviewQuery, show: Show) =>
  show === "mismatch" || query.sort.key === "lessons_left" || "lessons_left" in query.filters;

export function useOverview() {
  const { perms, tenantId } = usePermissions();
  const [scope, setScope] = useState<{ show: Show; revision: number }>({ show: "all", revision: 0 });
  const [summary, setSummary] = useState<OverviewSummary | null>(null);
  const [packagesLost, setPackagesLost] = useState(false);
  const canSeePackages = summary?.canSeePackages === true;

  const read = useCallback(async (query: OverviewQuery) => {
    try {
      return await fetchOverviewPage(query, scope.show);
    } catch (error) {
      if (refused(error) && needsPackages(query, scope.show)) setPackagesLost(true);
      throw error;
    }
  }, [scope]);
  const choices = useCallback(async (query: OverviewQuery, column: OverviewColumn) => {
    try {
      const result = await fetchOverviewChoices(query, column, scope.show);
      if (canSeePackages && !result.summary.canSeePackages) setPackagesLost(true);
      return result;
    } catch (error) {
      if (refused(error)) setPackagesLost(true);
      throw error;
    }
  }, [scope, canSeePackages]);
  const list = useServerTable<OverviewRow, OverviewColumn, OverviewColumn, "all", OverviewSummary>(
    initial, read, choices,
  );

  useLayoutEffect(() => {
    if (list.page || list.error) setSummary(list.page?.summary ?? null);
  }, [list.page, list.error]);

  const rows = list.page?.rows;
  const holders = canSeePackages ? rows?.filter(row => row.lessons_left !== null) ?? [] : [];
  const sizes = usePackageSizes(rows, holders.map(row => row.id));
  const lessonsBought = useMemo(() => {
    const today = todayInSg();
    return new Map(rows?.map(row => [row.id, familyLessonsBought(sizes, today, row.id, tenantId ?? "", row.lessons_left)]));
  }, [sizes, rows, tenantId]);

  useLayoutEffect(() => {
    if (!packagesLost) return;
    setPackagesLost(false);
    setSummary(null);
    setScope(previous => ({
      show: previous.show === "mismatch" ? "all" : previous.show, revision: previous.revision + 1,
    }));
    const { lessons_left: _, ...filters } = list.query.filters;
    list.change({ filters, sort: list.query.sort.key === "lessons_left" ? initial.sort : list.query.sort });
  }, [packagesLost, list]);

  function setShow(show: Show) {
    setScope(previous => ({ ...previous, show }));
    list.setOffset(0);
  }

  function clearAll() {
    setScope(previous => ({ ...previous, show: "all" }));
    list.change({ search: "", filters: {}, sort: list.error ? initial.sort : list.query.sort });
  }

  const narrowed = scope.show !== "all" || !!list.query.search.trim() || Object.keys(list.query.filters).length > 0;

  return {
    list, summary, narrowed, canSeePackages, canEdit: can(perms, "billing", "edit"),
    show: scope.show, setShow, filterRevision: scope.revision, clearAll, lessonsBought,
  };
}
