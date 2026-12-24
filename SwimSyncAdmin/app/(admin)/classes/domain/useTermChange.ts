import { useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { todayInSg } from "@/lib/lessonDates";
import { nextChange, periodOn, type Period } from "./periods";

type Answer<T> = { data: T | null; error: { message: string } | null };

export type TermSource<T> = {
  read: (ownerId: string) => PromiseLike<Answer<Period<T>[]>>;
  save: (ownerId: string, value: T, from: string, expected: T) => PromiseLike<Answer<string>>;
};
export type TermSaved<T> = { value: T; from: string; until: string | null };

const NOT_LOADED = "Could not load this. Try again.";

export function useTermChange<T>(source: TermSource<T>, onSaved: (saved: TermSaved<T>) => void) {
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [periods, setPeriods] = useState<Period<T>[] | null>(null);
  const [from, setFrom] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<TermSaved<T> | null>(null);
  const [today, setToday] = useState<Period<T> | null>(null);
  const [typed, setTyped] = useState("");

  const read = useGuardedLoad(async (isStale, id: string) => {
    try {
      const { data, error: failed } = await source.read(id);
      if (isStale()) return;
      if (failed || !data?.length) setError(failed?.message ?? NOT_LOADED);
      else {
        setPeriods(data);
        setToday(periodOn(data, todayInSg()));
      }
    } catch (e) {
      if (!isStale()) setError(e instanceof Error ? e.message : NOT_LOADED);
    }
  });

  function close() {
    setOwnerId(null);
    setPeriods(null);
    setError(null);
  }

  async function open(id: string) {
    setOwnerId(id);
    setPeriods(null);
    setFrom(todayInSg());
    setTyped("");
    setError(null);
    setSaved(null);
    await read(id);
  }

  async function submit(value: T) {
    const was = periods && periodOn(periods, from);
    if (!ownerId || !was || saving) return;
    setSaving(true);
    setError(null);
    try {
      const { data: until, error: refused } = await source.save(ownerId, value, from, was.value);
      if (refused) {
        setError(refused.message);
        await read(ownerId);
        return;
      }
      const change = { value, from, until };
      setSaved(change);
      if (!until || until >= todayInSg()) setToday({ from, value });
      close();
      onSaved(change);
    } catch (e) {
      setError(e instanceof Error ? e.message : "It could not be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return {
    isOpen: ownerId !== null,
    loading: ownerId !== null && periods === null && error === null,
    was: periods && periodOn(periods, from),
    next: periods && nextChange(periods, from),
    today,
    typed, setTyped,
    from, setFrom, saving, error, saved, open, close, submit,
  };
}
