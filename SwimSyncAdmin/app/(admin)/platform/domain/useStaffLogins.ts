import { useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import type { StaffLogin, StaffLoginBatch } from "@/lib/staffLogins";
import { postAs } from "../dao/platform.api";

export type LoginTarget = { tenantId: string; tenantName: string };

type Progress = {
  rows: StaffLogin[];
  total: number | null;
  suspended: boolean | null;
  next: string | null;
};
type Pass = { done: Progress } | { error: string; clear?: boolean } | null;

const NOTHING: Progress = { rows: [], total: null, suspended: null, next: null };
const FAILED = "The staff logins could not be checked. Please try again.";
const CHANGED =
  "This business or its staff changed while the logins were being checked. Check again.";

const allVerified = (p: Progress) => p.rows.every((row) => row.verified);

const add = (sofar: Progress, batch: StaffLoginBatch): Progress => ({
  rows: [...sofar.rows, ...batch.rows],
  total: batch.total,
  suspended: batch.suspended,
  next: batch.next,
});

function outcome({ tenantName }: LoginTarget, { suspended, total }: Progress) {
  return suspended
    ? `${tenantName} is suspended — its app is dark and all ${total} staff logins are blocked.`
    : `${tenantName} is operating — all ${total} staff logins are as they should be (individually disabled staff stay disabled).`;
}

async function readAll(
  tenantId: string,
  fix: boolean,
  from: Progress,
  isStale: () => boolean,
  show: (p: Progress) => void
): Promise<Pass> {
  let sofar = from;
  while (sofar.next || sofar.suspended === null) {
    const { res, json } = await postAs<StaffLoginBatch>("/api/staff-logins", {
      tenantId,
      after: sofar.next,
      fix,
    });
    if (isStale()) return null;
    if (!res.ok) return { error: json.error ?? FAILED };
    if (sofar.suspended !== null && json.suspended !== sofar.suspended) {
      return { error: CHANGED, clear: true };
    }
    sofar = add(sofar, json);
    show(sofar);
  }
  return { done: sofar };
}

export function useStaffLogins(setMessage: (m: string | null) => void) {
  const [target, setTarget] = useState<LoginTarget | null>(null);
  const [progress, setProgress] = useState<Progress>(NOTHING);
  const [busy, setBusy] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useGuardedLoad(
    async (isStale, to: LoginTarget | null, fix: boolean, from: Progress) => {
      setTarget(to);
      setProgress(from);
      setError(null);
      setBusy(to !== null);
      setFixing(to !== null && fix);
      if (!to) return;
      setMessage(
        `Staff logins at ${to.tenantName} are not confirmed yet. Choose Check staff logins from its menu.`
      );
      const stop = (pass: Pass) => {
        if (!pass || "done" in pass) return;
        if (pass.clear) setProgress(NOTHING);
        setError(pass.error);
      };
      try {
        let suspended = from.suspended;
        if (fix) {
          const fixed = await readAll(to.tenantId, true, from, isStale, setProgress);
          if (isStale()) return;
          if (!fixed || !("done" in fixed)) return stop(fixed);
          if (!allVerified(fixed.done)) return;
          suspended = fixed.done.suspended;
          setProgress(NOTHING);
          setFixing(false);
        }
        const checked = await readAll(to.tenantId, false, NOTHING, isStale, setProgress);
        if (isStale()) return;
        if (!checked || !("done" in checked)) return stop(checked);
        const { done } = checked;
        if (done.rows.length !== done.total || (fix && done.suspended !== suspended)) {
          return stop({ error: CHANGED, clear: true });
        }
        if (allVerified(done)) setMessage(outcome(to, done));
      } catch {
        if (!isStale()) setError(FAILED);
      } finally {
        if (!isStale()) {
          setBusy(false);
          setFixing(false);
        }
      }
    }
  );

  return {
    target,
    rows: progress.rows,
    total: progress.total,
    unfinished: progress.next !== null,
    busy,
    fixing,
    error,
    open: (to: LoginTarget) => run(to, false, NOTHING),
    finish: (to: LoginTarget, first: StaffLoginBatch) => run(to, true, add(NOTHING, first)),
    fix: () => run(target, true, progress.next && allVerified(progress) ? progress : NOTHING),
    close: () => run(null, false, NOTHING),
  };
}
