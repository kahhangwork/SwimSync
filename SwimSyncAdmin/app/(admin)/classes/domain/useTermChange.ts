import { useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { todayInSg } from "@/lib/lessonDates";
import { nextChange, periodOn, type Period } from "./periods";

type Answer<T> = { data: T | null; error: { message: string } | null };

export type TermSource<T> = {
  read: (classId: string) => PromiseLike<Answer<Period<T>[]>>;
  save: (classId: string, value: T, from: string, expected: T) => PromiseLike<Answer<string>>;
};

export function useTermChange<T>(source: TermSource<T>, onSaved: () => void) {
  const [classId, setClassId] = useState<string | null>(null);
  const [periods, setPeriods] = useState<Period<T>[] | null>(null);
  const [from, setFrom] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ value: T; from: string; until: string | null } | null>(null);
  const [today, setToday] = useState<Period<T> | null>(null);
  const [typed, setTyped] = useState("");

  const read = useGuardedLoad(async (isStale, id: string) => {
    try {
      const { data, error: failed } = await source.read(id);
      if (isStale()) return;
      if (failed || !data?.length) setError(failed?.message ?? "Could not load this class. Try again.");
      else {
        setPeriods(data);
        setToday(periodOn(data, todayInSg()));
      }
    } catch (e) {
      if (!isStale()) setError(e instanceof Error ? e.message : "Could not load this class. Try again.");
    }
  });

  function close() {
    setClassId(null);
    setPeriods(null);
    setError(null);
  }

  async function open(id: string) {
    setClassId(id);
    setPeriods(null);
    setFrom(todayInSg());
    setTyped("");
    setError(null);
    setSaved(null);
    await read(id);
  }

  async function submit(value: T) {
    const was = periods && periodOn(periods, from);
    if (!classId || !was || saving) return;
    setSaving(true);
    setError(null);
    try {
      const { data: until, error: refused } = await source.save(classId, value, from, was.value);
      if (refused) {
        setError(refused.message);
        await read(classId);
        return;
      }
      setSaved({ value, from, until });
      if (!until || until >= todayInSg()) setToday({ from, value });
      close();
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "It could not be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return {
    isOpen: classId !== null,
    loading: classId !== null && periods === null && error === null,
    was: periods && periodOn(periods, from),
    next: periods && nextChange(periods, from),
    today,
    typed, setTyped,
    from, setFrom, saving, error, saved, open, close, submit,
  };
}
