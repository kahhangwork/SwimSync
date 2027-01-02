import { useState } from "react";
import { useServerTable } from "@/components/useServerTable";
import { archiveLocation, fetchLocationPage, fetchLocationChoices } from "../dao/locations.repo";
import type { Location, LocationColumn, LocationQuery, LocationSummary } from "../types";

const initial: LocationQuery = {
  search: "", searchField: "all", filters: {}, sort: { key: "sort_order", dir: "asc" }, offset: 0, limit: 50,
};

export function useLocations() {
  const table = useServerTable<Location, LocationColumn, LocationColumn, "all", LocationSummary>(
    initial, fetchLocationPage, fetchLocationChoices,
  );
  const visible = table.pending || table.error !== null ? [] : table.page?.rows ?? [];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Location | null>(null);

  async function remove(l: Location) {
    if (l.active_class_count > 0) {
      setError(
        `"${l.name}" is still used by ${l.active_class_count} active class${
          l.active_class_count === 1 ? "" : "es"
        }. Move or retire those classes first.`
      );
      setRemoving(null);
      return;
    }
    setBusy(true);
    const { error: err } = await archiveLocation(l.id);
    setBusy(false);
    setRemoving(null);
    if (err) {
      if (err.code === "23514") table.reload();
      setError(
        err.code === "23514"
          ? `"${l.name}" is still used by an active class.`
          : "Could not remove that location."
      );
      return;
    }
    table.reload();
  }

  return {
    table,
    locations: visible,
    visible,
    sort: table.sort,
    loading: table.pending,
    loadFailed: table.error !== null,
    busy,
    setBusy,
    error,
    setError,
    removing,
    setRemoving,
    remove,
    load: table.reload,
  };
}
