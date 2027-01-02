import { useCallback, useRef, useState } from "react";
import { fetchChildren } from "../dao/progress.rpc";
import type { Loaded, ProgressChild } from "../types";
import { toChild } from "./children";
import { useRefreshUpdatesDue } from "./useUpdatesDue";

type State = { status: Loaded; children: ProgressChild[] };

const LOADING: State = { status: "loading", children: [] };
const FAILED: State = { status: "failed", children: [] };

const saves = { count: 0, of: new Map<string, number>() };

const withoutOldLate = (s: State, readAt: number): State => ({
  ...s,
  children: s.children.map((c) => ((saves.of.get(c.id) ?? 0) > readAt ? { ...c, late: null } : c)),
});

async function read(): Promise<State> {
  try {
    const { data, error } = await fetchChildren();
    return error || !data ? FAILED : { status: "ready", children: data.map((row) => toChild(row)) };
  } catch {
    return FAILED;
  }
}

export function useChildren() {
  const [state, setState] = useState<State>(LOADING);
  const latest = useRef(0);
  const readAt = useRef(0);
  const refreshDue = useRefreshUpdatesDue();

  const readList = useCallback(async () => {
    const asked = latest.current + 1;
    latest.current = asked;
    const shownAt = readAt.current;
    const startedAt = saves.count;
    setState((s) => (s.status === "failed" ? LOADING : withoutOldLate(s, shownAt)));
    const next = await read();
    if (asked !== latest.current) return;
    readAt.current = startedAt;
    setState(withoutOldLate(next, startedAt));
  }, []);

  const reload = useCallback(async () => {
    await Promise.all([readList(), refreshDue()]);
  }, [readList, refreshDue]);

  const restart = useCallback(async (childId: string) => {
    saves.count += 1;
    saves.of.set(childId, saves.count);
    await Promise.all([readList(), refreshDue(true)]);
  }, [readList, refreshDue]);

  return { ...state, reload, restart };
}
