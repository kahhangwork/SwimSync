import { useState } from "react";
import { useStartsOn } from "@/components/StartsOnField";
import { droppedDates } from "@/lib/enrolmentStart";
import { setEnrolmentStart } from "@/lib/enrolmentStart.rpc";
import { toSgDate } from "@/lib/lessonDates";

export interface ChangeStartTarget {
  studentId: string;
  fullName: string;
  classId: string;
  classTitle: string;
  enrolledAt: string;
}

export function useChangeStart(onDone: () => Promise<void> | void) {
  const [target, setTarget] = useState<ChangeStartTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = useStartsOn(target?.classId ?? null);
  const current = target ? toSgDate(target.enrolledAt) : "";

  function open(t: ChangeStartTarget) {
    setTarget(t);
    setError(null);
    start.reset(toSgDate(t.enrolledAt));
  }

  function close() {
    setTarget(null);
    setError(null);
  }

  async function save() {
    if (!target || start.value === current) return;
    if (start.value < current && start.holdForConfirmation()) return;
    setBusy(true);
    setError(null);
    const { error: err } = await setEnrolmentStart(
      target.studentId,
      target.classId,
      start.startsOnParam(),
      "change"
    );
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    setTarget(null);
    await onDone();
  }

  return {
    target,
    current,
    start,
    dropped: droppedDates(start.bounds.dayOfWeek, current, start.value),
    busy,
    error,
    open,
    close,
    save,
  };
}

export type ChangeStartState = ReturnType<typeof useChangeStart>;
