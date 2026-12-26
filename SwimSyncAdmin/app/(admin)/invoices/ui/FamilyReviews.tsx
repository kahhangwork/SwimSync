import { Button } from "@/components/ui/Button";
import { formatSgDate } from "@/lib/lessonDates";
import { useFamilyReviews } from "../domain/useFamilyReviews";

export function FamilyReviews({ school, onChanged }: { school: string; onChanged: () => void | Promise<void> }) {
  const { enabled, rows, error, busy, confirm, reason, setReason, keyOf } = useFamilyReviews(school, onChanged);
  if (!enabled || (!rows.length && !error)) return null;

  return (
    <section className="mb-5 rounded-card border border-status-warning-border bg-status-warning-bg p-4 text-body">
      <h2 className="font-semibold">Check the original family before billing</h2>
      {error && <p role="alert">{error}</p>}
      {rows.map(row => {
        const key = keyOf(row);
        return (
          <div key={key} className="mt-3 rounded-card bg-surface p-3">
            <p className="font-semibold">
              {row.student_name}{row.student_name === "Former student" && " " + row.student_id.slice(-8)}
              {" · "}{formatSgDate(row.lesson_day)}{" · Lesson "}{row.lesson_session_id.slice(-8)}
            </p>
            {row.parent_id && row.parent_name ? (
              <>
                <label className="my-2 block">
                  How did you verify that {row.parent_name} was responsible for this lesson?
                  <input className="mt-1 block w-full rounded-control border border-border-strong px-3 py-2" disabled={busy}
                    value={reason[key] ?? ""} onChange={event => setReason({ ...reason, [key]: event.target.value })} />
                </label>
                <Button variant="secondary" disabled={busy || !reason[key]?.trim()} onClick={() => confirm(row, key)}>
                  Review family
                </Button>
              </>
            ) : (
              <p>No family at this school can be confirmed. Check the original payment records with Billing before settling this lesson.</p>
            )}
          </div>
        );
      })}
    </section>
  );
}
