import { useEffect } from "react";
import { useAppStore } from "@/store/useAppStore";
import { fetchDueCount } from "../dao/progress.rpc";

export function useUpdatesDue(): number {
  const coachId = useAppStore((s) => s.session?.id);
  const due = useAppStore((s) => s.updatesDue);
  const setUpdatesDue = useAppStore((s) => s.setUpdatesDue);

  useEffect(() => {
    if (!coachId) return;
    let stale = false;
    const load = async () => {
      const { data, error } = await fetchDueCount();
      if (!stale && !error && typeof data === "number") setUpdatesDue(data);
    };
    void load();
    return () => {
      stale = true;
    };
  }, [coachId, setUpdatesDue]);

  return due;
}
