import { useCallback, useRef, useState } from "react";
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
  const { status, children, reload: reloadChildren } = useChildren();
  const { skills, reload: reloadSkills } = useSkillCount(studentId);
  const { status: timelineStatus, entries, reload: reloadTimeline } = useProgressTimeline(studentId, fetchTimeline);
  const [writing, setWriting] = useState<WritingBox | null>(null);
  const [settling, setSettling] = useState(false);
  const latest = useRef(0);
  const found = children.find((c) => c.id === studentId) ?? null;
  const child = found && settling ? { ...found, late: null } : found;

  const reload = useCallback(async () => {
    await Promise.all([reloadChildren(), reloadSkills(), reloadTimeline()]);
  }, [reloadChildren, reloadSkills, reloadTimeline]);

  const refresh = useCallback(async () => {
    const asked = ++latest.current;
    setSettling(true);
    try {
      await Promise.all([reloadChildren(), reloadTimeline()]);
    } finally {
      if (asked === latest.current) setSettling(false);
    }
  }, [reloadChildren, reloadTimeline]);

  return {
    status,
    child,
    skills,
    settling,
    timeline: { status: settling ? ("loading" as const) : timelineStatus, entries },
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
