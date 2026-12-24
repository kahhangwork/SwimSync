import { useCallback, useRef, useState } from "react";
import { fetchChildren } from "../dao/progress.rpc";
import type { Loaded, ProgressChild } from "../types";
import { toChild } from "./children";
import { useRefreshUpdatesDue } from "./useUpdatesDue";

type State = { status: Loaded; children: ProgressChild[] };

const LOADING: State = { status: "loading", children: [] };

export function useChildren() {
  const [state, setState] = useState<State>(LOADING);
  const latest = useRef(0);
  const refreshDue = useRefreshUpdatesDue();

  const readList = useCallback(async () => {
    const asked = latest.current + 1;
    latest.current = asked;
    setState((s) => (s.status === "failed" ? LOADING : s));
    const { data, error } = await fetchChildren();
    if (asked !== latest.current) return;
    setState(error || !data ? { status: "failed", children: [] } : { status: "ready", children: data.map((row) => toChild(row)) });
  }, []);

  const reload = useCallback(async () => {
    await Promise.all([readList(), refreshDue()]);
  }, [readList, refreshDue]);

  return { ...state, reload };
}
