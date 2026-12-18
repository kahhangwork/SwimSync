import { useEffect, useState } from "react";
import { useTableSort } from "@/components/Table";
import { archiveLocation, loadLocations } from "../dao/locations.repo";
import type { Location } from "../types";

export function useLocations() {
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Location | null>(null);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    const { data, error: failed } = await loadLocations();
    setLoadFailed(!!failed);

    setLocations(
      (data ?? []).map((l) => ({
        id: l.id,
        name: l.name,
        address: l.address,
        notes: l.notes,
        sort_order: l.sort_order,
        active_class_count: (l.classes ?? []).filter((c) => c.is_active).length,
        retired_class_count: (l.classes ?? []).filter((c) => !c.is_active).length,
      }))
    );
    setLoading(false);
  }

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
      setError(
        err.code === "23514"
          ? `"${l.name}" is still used by an active class.`
          : "Could not remove that location."
      );
      return;
    }
    load();
  }

  const sort = useTableSort<Location>({ key: "sort_order" });
  const visible = sort.apply(locations);

  return {
    locations,
    visible,
    sort,
    loading,
    loadFailed,
    busy,
    setBusy,
    error,
    setError,
    removing,
    setRemoving,
    remove,
    load,
  };
}
