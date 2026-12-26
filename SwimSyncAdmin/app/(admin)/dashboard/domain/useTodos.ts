import { useEffect, useState } from "react";
import { coverageByStudent } from "@/lib/packageCoverage";
import {
  countPendingClaims,
  fetchUnmarkedLessonCount,
  loadClaimedPackages,
  loadClaimedPaid,
  loadOverdue,
  loadUnassigned,
  NAMES_SHOWN,
} from "../dao/dashboard.repo";
import { progressReviewCount, repeatedMisses, studentPackageCoverage } from "../dao/dashboard.rpc";
import type { TodoList, Waiting } from "../types";
import { buildTodos, countLowPackages, type TodoInput } from "./todos";
import { loadBillingAlert } from "./billingAlert";
import type { DashboardAccess } from "./useDashboardAccess";
import type { Coverage } from "./useCoverage";

type Counted = { count: number | null; error: unknown };

const waitingOf = ({ count, error }: Counted, names: (string | null | undefined)[] = []): Waiting =>
  error || count === null ? null : { count, names: names.map((n) => n ?? "Unnamed family") };

function missedInARow({ data, error }: { data: { student_id: string; student_name: string }[] | null; error: unknown }): Waiting {
  if (error || !data) return null;
  const names = [...new Map(data.map((r) => [r.student_id, r.student_name])).values()];
  return { count: names.length, names: names.slice(0, NAMES_SHOWN) };
}

async function progressToCheck(): Promise<Waiting> {
  try {
    const { data, error } = await progressReviewCount();
    return error || data === null ? null : { count: data, names: [] };
  } catch {
    return null;
  }
}

export function useTodos({ tenantId, allowed }: DashboardAccess, tick: number, reminders: Coverage): TodoList | null {
  const [loaded, setLoaded] = useState<TodoInput | null>(null);
  const [progress, setProgress] = useState<{ waiting: Waiting; checking: boolean }>({ waiting: null, checking: true });

  useEffect(() => {
    if (!tenantId) return;
    let stale = false;
    let progressAnswered = false;
    const billing = allowed("billing");
    const packages = allowed("packages");

    void progressToCheck().then((waiting) => {
      if (stale) return;
      progressAnswered = true;
      setProgress({ waiting, checking: false });
    });

    void (async () => {
      const [unmarked, claims, unassigned, overdue, claimed, claimedPackages, coverage, misses, alert] = await Promise.all([
        fetchUnmarkedLessonCount(tenantId),
        countPendingClaims(),
        loadUnassigned(),
        billing ? loadOverdue() : null,
        billing ? loadClaimedPaid() : null,
        packages ? loadClaimedPackages() : null,
        packages ? studentPackageCoverage() : null,
        repeatedMisses(tenantId),
        billing ? loadBillingAlert(tenantId) : { summary: null, failed: false },
      ]);
      if (stale) return;
      if (!progressAnswered) setProgress((last) => ({ ...last, checking: true }));
      setLoaded({
          allowed,
          billing: alert,
          waiting: {
            unmarked: unmarked === null ? null : { count: unmarked, names: [] },
            claims: waitingOf(claims),
            unassigned: waitingOf(unassigned, (unassigned.data ?? []).map((s) => s.full_name)),
            overdue: overdue && waitingOf(overdue, (overdue.data ?? []).map((i) => i.parents?.profiles?.full_name)),
            claimed: claimed && waitingOf(claimed, (claimed.data ?? []).map((i) => i.parents?.profiles?.full_name)),
            claimedPackages:
              claimedPackages && waitingOf(claimedPackages, (claimedPackages.data ?? []).map((p) => p.parents?.profiles?.full_name)),
            misses: missedInARow(misses),
            packages:
              coverage === null || coverage.error
                ? null
                : { count: countLowPackages(coverageByStudent(coverage.data).values()), names: [] },
          },
        });
    })();
    return () => {
      stale = true;
    };
  }, [tenantId, tick]);

  if (!loaded) return null;
  return buildTodos({
    ...loaded,
    allowed,
    waiting: { ...loaded.waiting, ...reminders.waiting, progress: progress.waiting },
    checking: progress.checking ? [...reminders.checking, "progress"] : reminders.checking,
  });
}
