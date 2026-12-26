"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useLessonReview } from "@/components/LessonReview";
import { formatSgDate } from "@/lib/lessonDates";
import { familyReviews, type FamilyReview } from "../dao/invoices.rpc";

function caseKey(school: string, row: FamilyReview) {
  return [school, row.student_id, row.lesson_session_id, row.parent_id].join("/");
}

export function FamilyReviews({ school, onChanged }: { school: string; onChanged: () => void | Promise<void> }) {
  const { enabled, review } = useLessonReview();
  const [rows, setRows] = useState<FamilyReview[]>([]);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    async function load() {
      try {
        const result = await familyReviews(school);
        if (!live) return;
        const keys = new Set(result.map(row => caseKey(school, row)));
        setReason(current => Object.fromEntries(Object.entries(current).filter(([key]) => keys.has(key))));
        setRows(result);
      } catch {
        if (live) setError("Could not load family reviews. Reload before generating invoices.");
      }
    }
    void load();
    return () => { live = false; };
  }, [enabled, school, revision]);

  if (!enabled || (!rows.length && !error)) return null;

  async function confirm(row: FamilyReview, key: string) {
    const note = reason[key]?.trim();
    if (!note || !row.parent_id || busy) return;
    setBusy(true);
    setError(null);
    const result = await review("confirm_family", {
      parent: row.parent_id, student: row.student_id, session: row.lesson_session_id, reason: note,
    });
    setBusy(false);
    if (result.error) setError(result.error);
    if (result.confirmed) {
      setRows([]);
      setReason(({ [key]: _confirmed, ...remaining }) => remaining);
      setRevision(r => r + 1);
      try {
        await onChanged();
      } catch {
        setError("Family confirmed. Reload to check the updated billing records.");
      }
    }
  }

  return (
    <section className="mb-5 rounded-card border border-status-warning-border bg-status-warning-bg p-4 text-body">
      <h2 className="font-semibold">Check the original family before billing</h2>
      {error && <p role="alert">{error}</p>}
      {rows.map(row => {
        const key = caseKey(school, row);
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
