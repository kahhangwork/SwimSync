import { useEffect, useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { addDays } from "@/lib/calendarLessons";
import { todayInSg } from "@/lib/lessonDates";
import { nextChange, periodOn, type Period } from "./periods";

type Answer<T> = { data: T | null; error: { message: string } | null };

export type TermSource<T> = {
  read: (ownerId: string) => PromiseLike<Answer<Period<T>[]>>;
  save: (ownerId: string, value: T, from: string, expected: T, until: string) => PromiseLike<Answer<string>>;
};
export type TermSaved<T> = { value: T; from: string; until: string | null };

function lastDay<T>(periods: Period<T>[], from: string): string {
  const next = nextChange(periods, from);
  return next ? addDays(next.from, -1) : "infinity";
}

const NOT_LOADED = "Could not load this. Try again.";

export function useTermChange<T>(source: TermSource<T>, onSaved: (saved: TermSaved<T>) => void, showFor: string | null = null) {
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [periods, setPeriods] = useState<Period<T>[] | null>(null);
  const [from, setFrom] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<TermSaved<T> | null>(null);
  const [today, setToday] = useState<Period<T> | null>(null);
  const [coming, setComing] = useState<Period<T> | null>(null);
  const [unchecked, setUnchecked] = useState(false);
  const [typed, setTyped] = useState("");

  function show(data: Period<T>[]) {
    setToday(periodOn(data, todayInSg()));
    setComing(nextChange(data, todayInSg()));
    setUnchecked(false);
  }

  const read = useGuardedLoad(async (isStale, id: string, quietly = false) => {
    const fail = (message: string) => (quietly ? setUnchecked(true) : setError(message));
    try {
      const { data, error: failed } = await source.read(id);
      if (isStale()) return;
      if (failed || !data?.length) return fail(failed?.message ?? NOT_LOADED);
      if (!quietly) setPeriods(data);
      show(data);
    } catch (e) {
      if (!isStale()) fail(e instanceof Error ? e.message : NOT_LOADED);
    }
  });

  useEffect(() => {
    if (showFor) void read(showFor, true);
  }, [showFor, read]);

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
      const { data: until, error: refused } = await source.save(ownerId, value, from, was.value, lastDay(periods, from));
      if (refused) {
        setError(refused.message);
        await read(ownerId);
        return;
      }
      const change = { value, from, until };
      setSaved(change);
      if (!until || until >= todayInSg()) setToday({ from, value });
      if (!until) setComing(null);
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
    today, coming, unchecked,
    typed, setTyped,
    from, setFrom, saving, error, saved, open, close, submit,
  };
}
