"use client";

import { useEffect, useState } from "react";
import { useLessonReview } from "@/components/LessonReview";
import { familyReviews, type FamilyReview } from "../dao/invoices.rpc";

function caseKey(school: string, row: FamilyReview) {
  return [school, row.student_id, row.lesson_session_id, row.parent_id].join("/");
}

export function useFamilyReviews(school: string, onChanged: () => void | Promise<void>) {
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

  return { enabled, rows, error, busy, confirm, reason, setReason, keyOf: (row: FamilyReview) => caseKey(school, row) };
}
