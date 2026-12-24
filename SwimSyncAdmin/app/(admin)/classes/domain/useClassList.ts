import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { useServerTable } from "@/components/useServerTable";
import { completeTable } from "@/lib/tableQuery";
import type { ClassColumn, ClassQuery, ClassRecord, ClassSummary, Coach } from "../types";
import * as repo from "../dao/classes.repo";

const initial: ClassQuery = {
  search: "", searchField: "all", filters: {}, sort: { key: "start_time", dir: "asc" }, offset: 0, limit: 50,
};

export function useClassList() {
  const [coaches, setCoaches] = useState<Coach[]>([]);
  const [showRetired, setRetired] = useState(false);
  const read = useCallback((query: ClassQuery) => repo.fetchClassPage(query, showRetired), [showRetired]);
  const choices = useCallback((query: ClassQuery, column: ClassColumn) =>
    repo.fetchClassChoices(query, column, showRetired), [showRetired]);
  const list = useServerTable<ClassRecord, ClassColumn, ClassColumn, "all", ClassSummary>(
    initial, read, choices,
  );

  const [summary, setSummary] = useState<ClassSummary>();
  useLayoutEffect(() => {
    if (list.error || list.page) setSummary(list.page?.summary);
  }, [list.error, list.page]);

  const [locationOptions, setLocationOptions] = useState<{ id: string; name: string }[]>([]);
  const [locationError, setLocationError] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    completeTable(
      (offset, limit) => repo.fetchClassChoices({ ...initial, offset, limit }, "location_name", true),
      item => item.value,
      () => current,
    ).then(options => {
      if (!current) return;
      setLocationOptions(options.flatMap(({ value, label }) => value ? [{ id: value, name: label }] : []));
      setLocationError(false);
    }).catch(() => {
      if (!current) return;
      setLocationOptions([]);
      setLocationError(true);
    });
    return () => { current = false; };
  }, [revision]);

  function setLocationFilter(id: string) {
    const filters = { ...list.query.filters };
    if (id) filters.location_name = [id];
    else delete filters.location_name;
    list.setFilters(filters);
  }

  function setShowRetired(value: boolean) {
    setRetired(value);
    list.setOffset(0);
  }

  function clearAll() {
    setRetired(false);
    list.clearAll();
  }

  function load() {
    list.reload();
    setRevision(previous => previous + 1);
  }

  async function loadCoaches(seesPay: boolean, tenantId: string | null) {
    const [{ data }, { data: rates }] = await Promise.all([
      repo.loadCoaches(),
      seesPay ? repo.loadShadowRates() : { data: null },
    ]);
    const believable = rates && (rates.length > 0 || (!!tenantId && await repo.canStillView(tenantId, "wages")));
    const shadowRates = believable ? rates : null;
    const earliestShadowRate = new Map<string, string>();
    for (const r of shadowRates ?? []) {
      const seen = earliestShadowRate.get(r.coach_id);
      if (!seen || r.effective_from < seen) {
        earliestShadowRate.set(r.coach_id, r.effective_from);
      }
    }
    setCoaches(
      (data ?? []).map((c) => ({
        id: c.id,
        full_name: c.profiles?.full_name ?? "Unknown",
        email: c.profiles?.email,
        disabled: Boolean(c.disabled_at),
        shadowRateFrom: shadowRates ? earliestShadowRate.get(c.id) ?? null : undefined,
        shadowRateUnread: seesPay && !shadowRates,
      }))
    );
  }

  const locations = list.query.filters.location_name;
  return {
    list,
    classes: list.page?.rows ?? [],
    summary,
    coaches,
    locationOptions,
    locationError,
    locationFilter: locations?.length === 1 ? locations[0] ?? "" : "",
    setLocationFilter,
    showRetired,
    setShowRetired,
    clearAll,
    load,
    loadCoaches,
  };
}
