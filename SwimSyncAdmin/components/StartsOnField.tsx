"use client";


import { useEffect, useState } from "react";
import {
  needsStartConfirmation,
  parseBounds,
  startWarnings,
  todayOnly,
  type StartBounds,
} from "@/lib/enrolmentStart";
import { fetchStartBounds } from "@/lib/enrolmentStart.rpc";
import { todayInSg } from "@/lib/lessonDates";

export interface StartsOnState {
  bounds: StartBounds;
  value: string;
  setValue: (v: string) => void;
  confirmPending: boolean;
  holdForConfirmation: () => boolean;
  startsOnParam: () => string | null;
  reset: (initial?: string) => void;
}

export function useStartsOn(classId: string | null): StartsOnState {
  const [bounds, setBounds] = useState<StartBounds>(() => todayOnly(todayInSg()));
  const [value, setValueRaw] = useState<string>(() => todayInSg());
  const [confirmPending, setConfirmPending] = useState(false);

  useEffect(() => {
    const today = todayInSg();
    setConfirmPending(false);
    if (!classId) {
      setBounds(todayOnly(today));
      return;
    }
    let live = true;
    fetchStartBounds(classId).then(
      ({ data, error }) => {
        if (!live) return;
        setBounds(error ? todayOnly(today) : parseBounds(data, today));
      },
      () => {
        if (live) setBounds(todayOnly(today));
      }
    );
    return () => {
      live = false;
    };
  }, [classId]);

  return {
    bounds,
    value,
    setValue: (v) => {
      setValueRaw(v);
      setConfirmPending(false);
    },
    confirmPending,
    holdForConfirmation: () => {
      if (needsStartConfirmation(bounds, value, confirmPending)) {
        setConfirmPending(true);
        return true;
      }
      return false;
    },
    startsOnParam: () => (value === bounds.today ? null : value),
    reset: (initial) => {
      setValueRaw(initial ?? todayInSg());
      setConfirmPending(false);
    },
  };
}

const TONE: Record<string, string> = {
  sealed: "border-status-warning-border bg-status-warning-bg text-status-warning-text",
  unbilled: "border-status-warning-border bg-status-warning-bg text-status-warning-text",
  quiet: "border-border bg-ground text-ink-secondary",
};

export function StartsOnField({
  start,
  childName,
  label = "Starts on",
  saveLabel = "Save",
}: {
  start: StartsOnState;
  childName: string;
  label?: string;
  saveLabel?: string;
}) {
  const { bounds } = start;
  const warnings = startWarnings(bounds, start.value, childName || "This child");
  return (
    <div className="space-y-2">
      <label className="block text-body font-medium text-ink-secondary">
        {label}
        <input
          type="date"
          aria-label={label}
          value={start.value}
          min={bounds.floor}
          max={bounds.today}
          disabled={bounds.floor === bounds.today}
          onChange={(e) => e.target.value && start.setValue(e.target.value)}
          className="mt-1 w-full rounded-control border border-border-strong px-3 py-2 text-body disabled:bg-ground"
        />
      </label>
      {start.value !== bounds.today && (
        <p className="text-label text-ink-muted">
          For a child who already swam before today. They are expected from this date on.
        </p>
      )}
      {warnings.map((w) => (
        <p
          key={w.tone}
          data-tone={w.tone}
          className={`rounded-control border px-3 py-2 text-label ${TONE[w.tone]}`}
        >
          {w.text}
        </p>
      ))}
      {start.confirmPending && (
        <p role="alert" className="text-label font-semibold text-status-warning-text">
          Press {saveLabel} again to confirm this start date.
        </p>
      )}
    </div>
  );
}
