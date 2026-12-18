import { useState } from "react";
import type { ClassRow, Coach } from "../types";
import { ROW_LIMIT } from "../constants";
import * as repo from "../dao/classes.repo";
import { mapClassRow, filterClasses } from "./classRows";

export function useClassList() {
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [coaches, setCoaches] = useState<Coach[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [capped, setCapped] = useState(false);
  const [locationFilter, setLocationFilter] = useState("");
  const [showRetired, setShowRetired] = useState(false);

  async function load() {
    setLoading(true);
    const { data, error } = await repo.loadClasses();
    setLoadFailed(!!error);
    setCapped((data ?? []).length >= ROW_LIMIT);
    setClasses((data ?? []).map(mapClassRow));
    setLoading(false);
  }

  async function loadCoaches() {
    const [{ data }, { data: shadowRates }] = await Promise.all([
      repo.loadCoaches(),
      repo.loadShadowRates(),
    ]);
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
        shadowRateFrom: earliestShadowRate.get(c.id) ?? null,
      }))
    );
  }

  const filtered = filterClasses(classes, { search, locationFilter, showRetired });

  return {
    classes,
    coaches,
    loading,
    loadFailed,
    search,
    setSearch,
    capped,
    locationFilter,
    setLocationFilter,
    showRetired,
    setShowRetired,
    filtered,
    load,
    loadCoaches,
  };
}
