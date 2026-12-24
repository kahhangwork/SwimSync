import { useCallback, useRef, useState } from "react";
import { fetchChildren } from "../dao/progress.rpc";
import type { Loaded, ProgressChild } from "../types";
import { toChild } from "./children";
import { useRefreshUpdatesDue } from "./useUpdatesDue";

type State = { status: Loaded; children: ProgressChild[] };

const LOADING: State = { status: "loading", children: [] };
const FAILED: State = { status: "failed", children: [] };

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
  const refreshDue = useRefreshUpdatesDue();

  const readList = useCallback(async () => {
    const asked = latest.current + 1;
    latest.current = asked;
    setState((s) => (s.status === "failed" ? LOADING : s));
    const next = await read();
    if (asked === latest.current) setState(next);
  }, []);

  const reload = useCallback(async () => {
    await Promise.all([readList(), refreshDue()]);
  }, [readList, refreshDue]);

  const restart = useCallback(async () => {
    setState((s) => ({ ...s, children: s.children.map((c) => ({ ...c, late: null })) }));
    await reload();
  }, [reload]);

  return { ...state, reload, restart };
}
