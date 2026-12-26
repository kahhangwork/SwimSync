import { useEffect, useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { checkYear, confirmYear } from "../dao/holidays.repo";

export function useYearReview(school: string) {
  const [year, setYear] = useState<number | null>(null);
  const [confirmed, setConfirmed] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = useGuardedLoad(async (stale) => {
    try {
      const { data, error } = await checkYear(school);
      if (stale()) return;
      if (error || (data !== null && !Number.isInteger(data))) throw new Error();
      setYear(data);
      setFailed(false);
    } catch {
      if (!stale()) setFailed(true);
    }
  });
  useEffect(() => { void load(); }, [load, school]);
  async function confirm() {
    if (year === null || busy) return;
    setBusy(true);
    try {
      const { error } = await confirmYear(school, year);
      if (error && error.code !== "22023") throw new Error();
      if (!error) setConfirmed(year);
      await load();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return { failed, year, confirmed, busy, load, confirm };
}
