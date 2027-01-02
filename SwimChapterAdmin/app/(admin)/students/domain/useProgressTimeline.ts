import { useEffect, useRef, useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import * as rpc from "../dao/progress.rpc";
import { saveProblem, toTimeline, type ProgressUpdate, type TimelineEntry } from "./progressTimeline";

export type Editing = { seen: ProgressUpdate; words: string };

type Reply = PromiseLike<{ error: { code?: string; message: string } | null }>;

async function read(studentId: string): Promise<TimelineEntry[] | null> {
  try {
    const { data, error } = await rpc.studentTimeline(studentId);
    return error || !data ? null : toTimeline(data);
  } catch {
    return null;
  }
}

async function problemWith(request: () => Reply): Promise<string | null> {
  try {
    const { error } = await request();
    return error ? saveProblem(error) : null;
  } catch {
    return saveProblem(null);
  }
}

export function useProgressTimeline(studentId: string) {
  const [entries, setEntries] = useState<TimelineEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [takingBack, setTakingBack] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ id: string; message: string } | null>(null);
  const [unread, setUnread] = useState<readonly string[]>([]);
  const saving = useRef(false);

  const reload = useGuardedLoad(async (isStale) => {
    const next = await read(studentId);
    if (isStale()) return;
    setFailed(!next);
    if (!next) return;
    setEntries(next);
    setUnread([]);
  });

  useEffect(() => {
    void reload();
  }, [reload, studentId]);

  async function run(id: string, request: () => Reply): Promise<void> {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const message = await problemWith(request);
      if (message) setProblem({ id, message });
      else {
        setEditing(null);
        setUnread((ids) => [...ids, id]);
      }
      setTakingBack(null);
      await reload();
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const open = (next: Editing | null, asking: string | null) => {
    setProblem(null);
    setEditing(next);
    setTakingBack(asking);
  };

  const current = editing && entries?.find((entry) => entry.update?.id === editing.seen.id)?.update;

  return {
    status: entries ? ("ready" as const) : failed ? ("failed" as const) : ("loading" as const),
    refreshFailed: entries !== null && failed,
    entries: entries ?? [],
    editing,
    editingGone: editing !== null && !current,
    takingBack,
    unread,
    busy,
    problem,
    reload,
    edit: (update: ProgressUpdate) => open({ seen: update, words: update.words }, null),
    type: (words: string) => setEditing((now) => now && { ...now, words }),
    cancel: () => open(null, null),
    askTakeBack: (update: ProgressUpdate) => open(null, update.id),
    save: (update: ProgressUpdate) =>
      run(update.id, () =>
        (update.status === "shared" ? rpc.editSharedUpdate : rpc.shareUpdate)(update.id, update.version, editing?.words ?? "")),
    takeBack: (update: ProgressUpdate) => run(update.id, () => rpc.takeBackUpdate(update.id, update.version)),
  };
}

export type ProgressModel = ReturnType<typeof useProgressTimeline>;
