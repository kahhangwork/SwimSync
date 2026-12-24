import { useEffect, useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import * as rpc from "../dao/progress.rpc";
import type { OverdueState } from "../types";
import { groupByCoach } from "./progressRows";

async function read(): Promise<OverdueState> {
  try {
    const [settings, overdue] = await Promise.all([rpc.progressSettings(), rpc.overdueUpdates()]);
    const setting = settings.data?.[0];
    if (settings.error || overdue.error || !setting || !overdue.data) return { status: "failed" };
    if (setting.update_every === null) return { status: "off" };
    return { status: "ready", coaches: groupByCoach(overdue.data), total: overdue.data.length };
  } catch {
    return { status: "failed" };
  }
}

export function useOverdue() {
  const [state, setState] = useState<OverdueState>({ status: "loading" });

  const reload = useGuardedLoad(async (isStale) => {
    const next = await read();
    if (!isStale()) setState(next);
  });

  useEffect(() => {
    void reload();
  }, [reload]);

  return { state, reload };
}
