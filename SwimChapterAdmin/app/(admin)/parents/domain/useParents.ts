import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useServerTable } from "@/components/useServerTable";
import { todayInSg } from "@/lib/lessonDates";
import { familyLessonsBought } from "@/lib/packageSizes";
import { usePackageSizes } from "@/lib/packageSizes.hook";
import type { FamilyColumn, FamilyQuery, FamilyRecord, FamilyRow, FamilySummary } from "../types";
import { fetchFamilyChoices, fetchFamilyPage } from "../dao/parents.repo";
import { setFamilyActiveDao } from "../dao/parents.rpc";

const initial: FamilyQuery = {
  search: "", searchField: "all", filters: {}, sort: { key: "full_name", dir: "asc" }, offset: 0, limit: 50,
};

export function useParents() {
  const [scope, setScope] = useState({ showInactive: true, revision: 0 });
  const { showInactive } = scope;
  const [canSeePayment, setCanSeePayment] = useState(false);
  const read = useCallback((query: FamilyQuery) =>
    fetchFamilyPage(query, scope.showInactive), [scope]);
  const choices = useCallback(async (query: FamilyQuery, column: FamilyColumn) => {
    function invalidate() {
      setCanSeePayment(false);
      setScope(previous => ({ ...previous, revision: previous.revision + 1 }));
    }
    try {
      const result = await fetchFamilyChoices(query, column, scope.showInactive);
      if (canSeePayment && !result.summary.canSeePayment) invalidate();
      return result;
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "42501") invalidate();
      throw error;
    }
  }, [scope, canSeePayment]);
  const list = useServerTable<FamilyRecord, FamilyColumn, FamilyColumn, "all", FamilySummary>(
    initial, read, choices,
  );
  useLayoutEffect(() => {
    if (list.page || list.error) setCanSeePayment(list.page?.summary?.canSeePayment === true);
  }, [list.page, list.error]);

  const rows = list.page?.rows;
  const holders = canSeePayment ? rows?.filter(f => f.lessons_remaining !== null) ?? [] : [];
  const sizes = usePackageSizes(rows, holders.map(f => f.parent_id));
  const lessonsBought = useMemo(() => {
    const today = todayInSg();
    return new Map(rows?.map(f =>
      [f.id, familyLessonsBought(sizes, today, f.parent_id, f.tenant_id, f.lessons_remaining)]));
  }, [sizes, rows]);
  const narrowed = !!list.query.search.trim() || Object.keys(list.query.filters).length > 0;
  const nothingYet = !list.pending && list.page?.scopeTotal === 0 && showInactive && !narrowed;

  const [pending, setPending] = useState<FamilyRow | null>(null);
  const [takeChildren, setTakeChildren] = useState(true);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const saving = useRef(false);

  function toggleInactive() {
    setScope({ ...scope, showInactive: !showInactive });
    list.setOffset(0);
  }

  function clearAll() {
    setScope({ ...scope, showInactive: true });
    list.change({ search: "", filters: {}, sort: list.error ? initial.sort : list.query.sort });
  }

  function openModal(f: FamilyRow) {
    if (saving.current) return;
    setTakeChildren(true);
    setActionError(null);
    setPending(f);
  }

  async function apply() {
    if (!pending || saving.current) return;
    saving.current = true;
    setBusy(true);
    setActionError(null);
    try {
      const activeKids = pending.children.filter((c) => c.is_active).map((c) => c.id);
      const { error } = await setFamilyActiveDao(
        pending.parent_id,
        pending.tenant_id,
        !pending.is_active,
        pending.is_active && takeChildren ? activeKids : []
      );
      if (error) {
        setActionError(error);
        return;
      }
      setPending(null);
      list.reload();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Could not update this family.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return {
    list, showInactive, filterRevision: scope.revision, canSeePayment, toggleInactive, clearAll,
    lessonsBought, narrowed, nothingYet,
    pending, setPending, openModal, takeChildren, setTakeChildren, busy, actionError, apply,
  };
}
