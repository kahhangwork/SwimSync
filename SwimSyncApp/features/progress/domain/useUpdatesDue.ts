import { useCallback, useEffect } from "react";
import { useAppStore } from "@/store/useAppStore";
import { fetchDueCount } from "../dao/progress.rpc";

const newest = { current: 0 };
const outOfDate = { current: false };

async function readCount(): Promise<number | null> {
  try {
    const { data, error } = await fetchDueCount();
    return !error && typeof data === "number" ? data : null;
  } catch {
    return null;
  }
}

async function readUpdatesDue(coachId: string): Promise<void> {
  const ask = newest.current + 1;
  newest.current = ask;
  const count = await readCount();
  const { session, setUpdatesDue } = useAppStore.getState();
  if (ask !== newest.current || session?.id !== coachId) return;
  if (count !== null) {
    outOfDate.current = false;
    setUpdatesDue(count);
  } else if (outOfDate.current) setUpdatesDue(0);
}

export function useRefreshUpdatesDue(): (saved?: boolean) => Promise<void> {
  const coachId = useAppStore((s) => s.session?.id);
  return useCallback(async (saved = false) => {
    if (saved) outOfDate.current = true;
    if (coachId) await readUpdatesDue(coachId);
  }, [coachId]);
}

export function useUpdatesDue(): number {
  const due = useAppStore((s) => s.updatesDue);
  const coachId = useAppStore((s) => s.session?.id);

  useEffect(() => {
    if (coachId) void readUpdatesDue(coachId);
  }, [coachId]);

  return due;
}
