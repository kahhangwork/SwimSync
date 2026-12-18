
import { useEffect, useState } from "react";
import { familyLessonsByParent } from "@/lib/packageCoverage";
import { todayInSg } from "@/lib/lessonDates";
import type { FamilyRow } from "../types";
import { loadFamilies, loadKids } from "../dao/parents.repo";
import { loadLiveBalances, setFamilyActiveDao } from "../dao/parents.rpc";
import { filterFamilies, toFamilyRows } from "./parentsRows";

export function useParents() {
  const [families, setFamilies] = useState<FamilyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [showInactive, setShowInactive] = useState(true);
  const [pending, setPending] = useState<FamilyRow | null>(null);
  const [pkgByParent, setPkgByParent] = useState<Map<string, number>>(new Map());
  const [takeChildren, setTakeChildren] = useState(true);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    const { data, error } = await loadFamilies();
    setLoadFailed(!!error);

    const rows = data ?? [];
    const parentIds = rows.map((r) => r.parent_id);

    const { data: live } = await loadLiveBalances();
    setPkgByParent(familyLessonsByParent(live ?? [], todayInSg()));

    const { data: kids } = await loadKids(parentIds);

    setFamilies(toFamilyRows(rows, kids ?? []));
    setLoading(false);
  }

  function openModal(f: FamilyRow) {
    setTakeChildren(true);
    setActionError(null);
    setPending(f);
  }

  async function apply() {
    if (!pending) return;
    setBusy(true);
    setActionError(null);
    const activeKids = pending.children.filter((c) => c.is_active).map((c) => c.id);
    const { error } = await setFamilyActiveDao(
      pending.parent_id,
      pending.tenant_id,
      !pending.is_active,
      pending.is_active && takeChildren ? activeKids : []
    );
    setBusy(false);
    if (error) {
      setActionError(error);
      return;
    }
    setPending(null);
    await load();
  }

  const filtered = filterFamilies(families, search, showInactive);

  return {
    families,
    loading,
    loadFailed,
    search,
    setSearch,
    showInactive,
    setShowInactive,
    pending,
    setPending,
    openModal,
    pkgByParent,
    takeChildren,
    setTakeChildren,
    busy,
    actionError,
    apply,
    filtered,
  };
}
