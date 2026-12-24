import { useCallback, useRef, useState } from "react";
import { toTimeline, type TimelineEntry, type TimelineRow } from "@/lib/progressTimeline";

type FetchTimeline = (studentId: string) => PromiseLike<{ data: TimelineRow[] | null; error: unknown }>;

export type TimelineState = { status: "loading" | "failed" | "ready"; entries: TimelineEntry[] };

const LOADING: TimelineState = { status: "loading", entries: [] };

async function read(fetchTimeline: FetchTimeline, studentId: string): Promise<TimelineState> {
  try {
    const { data, error } = await fetchTimeline(studentId);
    if (error || !data) return { status: "failed", entries: [] };
    return { status: "ready", entries: toTimeline(data) };
  } catch {
    return { status: "failed", entries: [] };
  }
}

export function useProgressTimeline(studentId: string, fetchTimeline: FetchTimeline) {
  const [held, setHeld] = useState<{ studentId: string; state: TimelineState }>({ studentId, state: LOADING });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const asked = ++latest.current;
    const state = await read(fetchTimeline, studentId);
    if (asked === latest.current) setHeld({ studentId, state });
  }, [studentId, fetchTimeline]);

  const restart = useCallback(async () => {
    setHeld({ studentId, state: LOADING });
    await reload();
  }, [studentId, reload]);

  return { ...(held.studentId === studentId ? held.state : LOADING), reload, restart };
}
