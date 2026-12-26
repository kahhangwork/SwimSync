
import { useState } from "react";
import { useLessonReview } from "@/components/LessonReview";
import * as rpc from "../dao/packages.rpc";
import type { ChildOption, Purchase } from "../types";

type Shared = {
  setBusy: (b: boolean) => void;
  reload: () => void;
  childOptions: Map<string, ChildOption[]>;
};

export function useChangeChild({ setBusy, reload, childOptions }: Shared) {
  const { enabled, review } = useLessonReview();
  const [target, setTarget] = useState<Purchase | null>(null);
  const [childId, setChildId] = useState("");
  const [changeError, setChangeError] = useState<string | null>(null);

  const options: ChildOption[] = target
    ? (childOptions.get(target.parent_id) ?? []).filter((c) => c.id !== target.student_id)
    : [];

  function openChangeChild(p: Purchase) {
    setTarget(p);
    const others = (childOptions.get(p.parent_id) ?? []).filter((c) => c.id !== p.student_id);
    setChildId(others.length === 1 ? others[0].id : "");
    setChangeError(null);
  }

  function closeChangeChild() {
    setTarget(null);
    setChangeError(null);
  }

  async function saveChangeChild() {
    if (!target || !childId) return;
    setBusy(true);
    setChangeError(null);
    if (enabled) {
      const result = await review("reassign", { package: target.id, student: childId });
      setBusy(false);
      if (!result.confirmed) return setChangeError(result.error);
    } else {
      const { error } = await rpc.reassignPackageChild({ p_package: target.id, p_student: childId });
      setBusy(false);
      if (error) return setChangeError(error.message || "Could not change the child.");
    }
    setTarget(null);
    reload();
  }

  return {
    target,
    options,
    childId,
    setChildId,
    changeError,
    openChangeChild,
    closeChangeChild,
    saveChangeChild,
  };
}

export type ChangeChildForm = ReturnType<typeof useChangeChild>;
