
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { useAppStore } from "@/store/useAppStore";

export function useCoachHasPayouts(): boolean {
  const sessionId = useAppStore((s) => s.session?.id);
  const [hasPayouts, setHasPayouts] = useState(false);

  useEffect(() => {
    let alive = true;

    if (!sessionId) {
      setHasPayouts(false);
      return;
    }

    (async () => {
      try {
        const { count, error } = await supabase
          .from("coach_payouts")
          .select("id", { count: "exact", head: true });

        if (!alive) return;
        setHasPayouts(!error && (count ?? 0) > 0);
      } catch {
        if (alive) setHasPayouts(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [sessionId]);

  return hasPayouts;
}
