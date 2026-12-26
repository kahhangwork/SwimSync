import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { checkYear, confirmYear } from "../dao/holidays.repo";

export function YearReview({ school }: { school: string }) {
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
  if (failed) return (
    <div role="alert" className="mb-4 flex items-center gap-3 text-body">
      Could not verify the holiday review.
      <Button variant="secondary" onClick={() => load()}>Retry</Button>
    </div>
  );
  if (year === null) return confirmed ? <p role="status" className="mb-4">{confirmed} holidays confirmed.</p> : null;
  return (
    <section className="mb-4 space-y-2 rounded-card border border-border bg-surface p-4 text-body">
      <h2 className="font-semibold">Review your {year} holidays</h2>
      <p>Check when the school will close. If lessons run on all public holidays, you can confirm an empty list.
        Confirmation leaves lessons, packages and charges unchanged.</p>
      <Button onClick={confirm} disabled={busy}>{busy ? "Confirming…" : `Confirm ${year} holidays`}</Button>
    </section>
  );
}
