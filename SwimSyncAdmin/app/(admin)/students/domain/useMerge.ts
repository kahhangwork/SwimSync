
import { useState } from "react";
import * as rpc from "../dao/students.rpc";
import type { StudentRow } from "../types";
import { findDuplicatePairs, type DupPair } from "./duplicateStudents";

export function useMerge(students: StudentRow[], reload: () => Promise<void>) {
  const [merging, setMerging] = useState<DupPair | null>(null);
  const [mergeBusy, setMergeBusy] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);

  const dupPairs = findDuplicatePairs(
    students.map((s) => ({
      id: s.id,
      full_name: s.full_name,
      date_of_birth: s.date_of_birth,
      parentId: s.parent_id,
      lessons: s.lessons,
      isActive: s.is_active,
    }))
  );

  async function doMerge(pair: DupPair) {
    setMergeBusy(true);
    setMergeError(null);
    const { error } = await rpc.mergeStudents(pair.survivor.id, pair.duplicate.id);
    setMergeBusy(false);
    if (error) {
      setMergeError(error.message);
      return;
    }
    setMerging(null);
    await reload();
  }

  return {
    dupPairs,
    merging,
    mergeBusy,
    mergeError,
    review: (pair: DupPair) => setMerging(pair),
    close: () => {
      setMerging(null);
      setMergeError(null);
    },
    doMerge,
  };
}

export type MergeState = ReturnType<typeof useMerge>;
