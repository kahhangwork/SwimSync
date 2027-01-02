import { useCallback, useEffect, useState } from "react";
import { fetchClassColours } from "../dao/students.repo";

export type ClassColourOf = (classId: string) => string | null | undefined;

export function useClassColours(): ClassColourOf {
  const [colours, setColours] = useState<Map<string, string | null>>();
  useEffect(() => {
    let stale = false;
    fetchClassColours().then(
      (rows) => { if (!stale) setColours(new Map(rows.map((c) => [c.id, c.colour]))); },
      () => { if (!stale) setColours(undefined); },
    );
    return () => { stale = true; };
  }, []);
  return useCallback((classId) => colours?.get(classId), [colours]);
}
