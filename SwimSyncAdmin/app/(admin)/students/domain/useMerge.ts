
import { useMemo, useRef, useState } from "react";
import { contactNumber, phoneError } from "@/lib/contactPhone";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import * as rpc from "../dao/students.rpc";
import type { StudentRow } from "../types";
import { findDuplicatePairs, type DupPair } from "./duplicateStudents";

export function useMerge(students: StudentRow[], reload: () => Promise<void>) {
  const [merging, setMerging] = useState<DupPair | null>(null);
  const [mergeBusy, setMergeBusy] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);

  const dupPairs = useMemo(() => findDuplicatePairs(
    students.map((s) => ({
      id: s.id,
      full_name: s.full_name,
      date_of_birth: s.date_of_birth,
      parentId: s.parent_id,
      lessons: s.lessons,
      isActive: s.is_active,
    }))
  ), [students]);

  const [snapshot, setSnapshot] = useState<{ review_version: string; inherited_phone: string | null } | null>(null);
  const [phone, setPhone] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const writing = useRef(false);
  const [progress, setProgress] = useState<string | null>(null);
  const original = snapshot?.inherited_phone ?? null;
  const repair = original !== null && contactNumber(original) !== original;

  const review = useGuardedLoad(async (isStale, pair: DupPair | null) => {
    if (writing.current) return;
    setMerging(pair);
    setMergeBusy(pair !== null);
    setMergeError(null);
    setSnapshot(null);
    setConfirmClear(false);
    setPhone("");
    if (!pair) return;
    try {
      const { data, error } = await rpc.studentMergeContact(pair.survivor.id, pair.duplicate.id, "review");
      if (isStale()) return;
      const row = data?.[0];
      if (error || !row?.review_version || row.inherited_phone === undefined) {
        setMergeError(error?.message ?? "Could not check the provisional phone. Reopen to retry.");
        return;
      }
      setSnapshot(row);
      setPhone(row.inherited_phone ?? "");
    } catch {
      if (!isStale()) setMergeError("Could not check these records. Reopen to retry.");
    } finally {
      if (!isStale()) setMergeBusy(false);
    }
  });

  async function submit(action: "merge" | "correct" | "clear") {
    if (!merging || !snapshot || writing.current || mergeBusy) return;
    if (repair !== (action !== "merge") || (action === "clear" && !confirmClear)) return;
    const value = action === "correct" ? contactNumber(phone) : "";
    if (value === null) return setMergeError(phoneError);
    writing.current = true;
    setProgress(action === "merge" ? "Merging records…" : "Saving provisional phone…");
    setMergeBusy(true);
    setMergeError(null);
    try {
      const { error } = await rpc.studentMergeContact(
        merging.survivor.id, merging.duplicate.id, action, snapshot.review_version, value,
      );
      if (error) {
        setSnapshot(null);
        setMergeError(error.message);
        return;
      }
      setSnapshot(null);
      setProgress(action === "merge" ? "Merged. Refreshing students…" : "Saved. Refreshing students…");
      await reload();
      setMerging(null);
    } catch {
      setSnapshot(null);
      setMergeError("Refresh the student list to check the result before trying again.");
    } finally {
      writing.current = false;
      setProgress(null);
      setMergeBusy(false);
    }
  }

  return {
    dupPairs, merging, progress, mergeBusy, mergeError, review, close: () => review(null), submit,
    ready: snapshot !== null, repair, phone, setPhone, confirmClear, setConfirmClear,
  };
}

export type MergeState = ReturnType<typeof useMerge>;
