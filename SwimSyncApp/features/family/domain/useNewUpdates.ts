import { useEffect, useState } from "react";
import { fetchNewProgress } from "../dao/family.rpc";
import type { Child, Family } from "../types";

async function readNew(): Promise<Set<string> | null> {
  try {
    const { data, error } = await fetchNewProgress();
    return error || !data ? null : new Set(data.map((row) => row.student_id));
  } catch {
    return null;
  }
}

export function useNewUpdates(family: Family): Child[] {
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    let stale = false;
    const load = async () => {
      const next = await readNew();
      if (next && !stale) setFresh(next);
    };
    void load();
    return () => {
      stale = true;
    };
  }, [family]);

  return family.children.filter((child) => fresh.has(child.id));
}
