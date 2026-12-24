import { useCallback, useState } from "react";
import type { TimelineEntry } from "@/lib/progressTimeline";
import { useProgressTimeline } from "@/lib/useProgressTimeline";
import { fetchTimeline } from "../dao/progress.rpc";
import type { WritingBox } from "../types";
import { useChildren } from "./useChildren";
import { useSkillCount } from "./useSkillCount";

function lastOfMine(entries: readonly TimelineEntry[]): WritingBox["last"] {
  const mine = entries.find((e) => e.update?.mine);
  return mine?.update ? { when: `Your last update, ${mine.when.split(",")[0]}`, words: mine.update.words } : null;
}

export function useStudentPage(studentId: string) {
  const { status, children, reload: reloadChildren, restart: restartChildren } = useChildren();
  const { skills, reload: reloadSkills } = useSkillCount(studentId);
  const { status: timelineStatus, entries, reload: reloadTimeline, restart: restartTimeline } = useProgressTimeline(studentId, fetchTimeline);
  const [writing, setWriting] = useState<WritingBox | null>(null);
  const child = children.find((c) => c.id === studentId) ?? null;

  const reload = useCallback(async () => {
    await Promise.all([reloadChildren(), reloadSkills(), reloadTimeline()]);
  }, [reloadChildren, reloadSkills, reloadTimeline]);

  const refresh = useCallback(async () => {
    await Promise.all([restartChildren(studentId), restartTimeline()]);
  }, [restartChildren, restartTimeline, studentId]);

  return {
    status,
    child,
    skills,
    timeline: { status: timelineStatus, entries },
    reload,
    refresh,
    reloadTimeline,
    writing,
    write: () => {
      if (child) setWriting({ child, change: null, last: lastOfMine(entries) });
    },
    change: ({ update }: TimelineEntry) => {
      if (!child || !update || update.version === null) return;
      setWriting({ child, change: { id: update.id, version: update.version, words: update.words }, last: null });
    },
    closeWriting: () => setWriting(null),
  };
}

export type StudentPage = ReturnType<typeof useStudentPage>;
