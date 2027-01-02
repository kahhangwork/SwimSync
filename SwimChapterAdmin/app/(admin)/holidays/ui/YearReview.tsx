import { Button } from "@/components/ui/Button";
import { useYearReview } from "../domain/useYearReview";

export function YearReview({ school }: { school: string }) {
  const { failed, year, confirmed, busy, load, confirm } = useYearReview(school);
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
