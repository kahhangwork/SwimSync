import { useEffect, useMemo, useRef, useState } from "react";
import { useProgressTimeline } from "@/lib/useProgressTimeline";
import { NEWEST_PROGRESS } from "../constants";
import { fetchTimeline, markProgressSeen } from "../dao/family.rpc";
import type { Family } from "../types";

async function saveSeen(childId: string, ids: string[]) {
  const { error } = await markProgressSeen(childId, ids);
  if (error) throw error;
}

export function useChildProgress(family: Family, childId: string) {
  const { status, entries, reload } = useProgressTimeline(childId, fetchTimeline);
  const [all, setAll] = useState(false);
  const seen = useRef(new Set<string>());
  const shown = useMemo(() => (all ? entries : entries.slice(0, NEWEST_PROGRESS)), [all, entries]);

  useEffect(() => {
    void reload();
  }, [family, reload]);

  useEffect(() => {
    const ids = shown.flatMap(({ update }) => (update && !seen.current.has(update.id) ? [update.id] : []));
    if (ids.length === 0) return;
    ids.forEach((id) => seen.current.add(id));
    saveSeen(childId, ids).catch(() => ids.forEach((id) => seen.current.delete(id)));
  }, [childId, shown]);

  return { status, shown, more: entries.length > shown.length, showAll: () => setAll(true), reload };
}
