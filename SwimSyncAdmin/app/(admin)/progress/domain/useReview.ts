import { useEffect, useRef, useState } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { can } from "@/lib/permissions";
import * as rpc from "../dao/progress.rpc";
import type { Draft, Problem, ReviewCard, ReviewRow } from "../types";
import { reviewCards, saveProblem } from "./progressRows";

export type Decision = "share" | "dont_share";

const DONE: Record<Decision, (name: string) => string> = {
  share: (name) => `Shared with ${name}'s parent.`,
  dont_share: (name) => `Not shared. You can still share it from ${name}'s Swimming tab in Students.`,
};

const without = <V,>(all: Record<string, V>, id: string): Record<string, V> =>
  Object.fromEntries(Object.entries(all).filter(([key]) => key !== id));

async function send(card: ReviewCard, decision: Decision): Promise<string | null> {
  try {
    const { error } = decision === "share"
      ? await rpc.shareUpdate(card.id, card.row.update_version, card.words)
      : await rpc.dontShareUpdate(card.id, card.row.update_version);
    return error ? saveProblem(error) : null;
  } catch {
    return saveProblem(null);
  }
}

async function waitingRows(): Promise<ReviewRow[] | null> {
  try {
    const { data, error } = await rpc.reviewQueue();
    return error ? null : data;
  } catch {
    return null;
  }
}

export function useReview() {
  const { perms } = usePermissions();
  const [queue, setQueue] = useState<ReviewRow[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [problems, setProblems] = useState<Record<string, Problem>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const saving = useRef(false);

  const reload = useGuardedLoad(async (isStale) => {
    const rows = await waitingRows();
    if (isStale()) return;
    setLoadFailed(!rows);
    if (rows) setQueue(rows);
  });

  useEffect(() => {
    void reload();
  }, [reload]);

  function type(card: ReviewCard, words: string) {
    const seen = drafts[card.id]?.row ?? card.row;
    const untouched = card.state === "open" && words === card.row.words;
    setDrafts(untouched ? without(drafts, card.id) : { ...drafts, [card.id]: { row: seen, words } });
  }

  function forget(id: string) {
    setDrafts((all) => without(all, id));
    setProblems((all) => without(all, id));
  }

  async function decide(card: ReviewCard, decision: Decision) {
    if (saving.current) return;
    saving.current = true;
    setBusy(card.id);
    setDone(null);
    setProblems({});
    try {
      const problem = await send(card, decision);
      const name = card.row.student_name;
      if (problem) {
        setProblems({ [card.id]: { name, message: problem } });
      } else {
        setQueue((rows) => rows?.filter((row) => row.update_id !== card.id) ?? null);
        forget(card.id);
        setDone(DONE[decision](name));
      }
      await reload();
    } finally {
      saving.current = false;
      setBusy(null);
    }
  }

  const cards = reviewCards(queue ?? [], drafts);
  const shown = new Set(cards.map((card) => card.id));

  return {
    status: queue ? ("ready" as const) : loadFailed ? ("failed" as const) : ("loading" as const),
    refreshFailed: queue !== null && loadFailed,
    canEdit: can(perms, "operations", "edit"),
    waiting: queue?.length ?? 0,
    cards,
    problems,
    lost: Object.entries(problems).filter(([id]) => !shown.has(id)).map(([, problem]) => problem.name),
    busy,
    done,
    type,
    forget,
    decide,
    reload,
  };
}

export type ReviewModel = ReturnType<typeof useReview>;
