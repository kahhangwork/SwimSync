import { useCallback, useEffect } from "react";
import { useAppStore } from "@/store/useAppStore";
import { fetchDueCount } from "../dao/progress.rpc";

const newest = { current: 0 };

async function readUpdatesDue(coachId: string): Promise<void> {
  const ask = newest.current + 1;
  newest.current = ask;
  const { data, error } = await fetchDueCount();
  const { session, setUpdatesDue } = useAppStore.getState();
  if (ask !== newest.current || session?.id !== coachId) return;
  if (!error && typeof data === "number") setUpdatesDue(data);
}

export function useRefreshUpdatesDue(): () => Promise<void> {
  const coachId = useAppStore((s) => s.session?.id);
  return useCallback(async () => {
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
