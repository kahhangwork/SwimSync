import { useEffect, useState } from "react";
import * as rpc from "../dao/progress.rpc";
import { historyLines, type HistoryLine } from "./progressTimeline";

export type HistoryState = { status: "loading" } | { status: "failed" } | { status: "ready"; lines: HistoryLine[] };

async function read(updateId: string): Promise<HistoryState> {
  try {
    const { data, error } = await rpc.updateHistory(updateId);
    return error || !data ? { status: "failed" } : { status: "ready", lines: historyLines(data) };
  } catch {
    return { status: "failed" };
  }
}

export function useUpdateHistory(updateId: string, version: number): HistoryState {
  const [state, setState] = useState<HistoryState>({ status: "loading" });

  useEffect(() => {
    let current = true;
    void read(updateId).then((next) => {
      if (current) setState(next);
    });
    return () => {
      current = false;
    };
  }, [updateId, version]);

  return state;
}
