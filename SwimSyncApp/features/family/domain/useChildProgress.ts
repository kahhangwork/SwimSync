import { useEffect, useMemo, useRef, useState } from "react";
import type { TimelineEntry } from "@/lib/progressTimeline";
import { useProgressTimeline } from "@/lib/useProgressTimeline";
import { NEWEST_PROGRESS } from "../constants";
import { fetchTimeline, markProgressSeen } from "../dao/family.rpc";
import type { Family } from "../types";

async function saveSeen(childId: string, ids: string[]) {
  const { error } = await markProgressSeen(childId, ids);
  if (error) throw error;
}

export function useChildProgress(family: Family, childId: string, showing: boolean) {
  const { status, entries, reload } = useProgressTimeline(childId, fetchTimeline);
  const [all, setAll] = useState(false);
  const told = useRef<{ read: TimelineEntry[]; ids: Set<string> }>({ read: entries, ids: new Set() });
  const shown = useMemo(() => (all ? entries : entries.slice(0, NEWEST_PROGRESS)), [all, entries]);

  useEffect(() => {
    void reload();
  }, [family, reload]);

  useEffect(() => {
    if (!showing) return;
    if (told.current.read !== entries) told.current = { read: entries, ids: new Set() };
    const seen = told.current.ids;
    const ids = shown.flatMap(({ update }) => (update && !seen.has(update.id) ? [update.id] : []));
    if (ids.length === 0) return;
    ids.forEach((id) => seen.add(id));
    saveSeen(childId, ids).catch(() => ids.forEach((id) => seen.delete(id)));
  }, [childId, entries, showing, shown]);

  return { status, shown, more: entries.length > shown.length, showAll: () => setAll(true), reload };
}
