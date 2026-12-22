import { useEffect, useMemo, useState } from "react";
import { loadManualExtensions, type ExtensionEvent } from "../dao/packages.repo";
import { formatSgStamp } from "@/lib/lessonDates";
import { DMY } from "../constants";
import type { Purchase } from "../types";

type Loaded = { rows: Purchase[]; events: ExtensionEvent[] | null };

const NO_ROWS: Purchase[] = [];
const FAILED = ["Could not load the manual extension history."];

export function useExtensionHistory(pageRows: Purchase[] | undefined) {
  const rows = pageRows ?? NO_ROWS;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const ids = useMemo(() => rows.filter((p) => p.manual_extension_days > 0).map((p) => p.id), [rows]);

  useEffect(() => {
    if (!ids.length) return;
    let live = true;
    loadManualExtensions(ids).then(
      (events) => { if (live) setLoaded({ rows, events }); },
      () => { if (live) setLoaded({ rows, events: null }); }
    );
    return () => { live = false; };
  }, [ids, rows]);

  return (p: Purchase): string[] => {
    if (p.manual_extension_days <= 0) return [];
    if (loaded?.rows !== rows) return ["Loading manual extensions…"];
    if (!loaded.events) return FAILED;
    const events = loaded.events.filter((e) => e.parent_package_id === p.id);
    if (events.reduce((sum, e) => sum + e.delta_days, 0) !== p.manual_extension_days) return FAILED;
    return events.map((e) =>
      `${formatSgStamp(e.created_at, DMY)} · +${e.delta_days} day${e.delta_days === 1 ? "" : "s"} · ${e.reason.trim() || "No reason given"}`
    );
  };
}
