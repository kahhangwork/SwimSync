import { useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { recordAbsence, withdrawAbsence } from "../dao/family.rpc";
import type { Lesson } from "../types";
import { formatTime, shortDay } from "./format";

const CAN_EXPLAIN = "P0001";

const whyNot = (error: { code?: string; message: string }): string => {
  if (error.code !== CAN_EXPLAIN || !error.message) return "it could not be saved. Check your connection and try again";
  return error.message.replace(/\.$/, "");
};

export const whenOf = (l: Pick<Lesson, "date" | "start">) => `${shortDay(l.date)}, ${formatTime(l.start)}`;

export function changesOf(lessons: readonly Lesson[], ticked: ReadonlySet<string>) {
  return {
    away: lessons.filter((l) => ticked.has(l.key) && !l.notice),
    back: lessons.filter((l) => !ticked.has(l.key) && l.notice),
  };
}

export function useAbsence(reload: () => Promise<unknown>) {
  const showToast = useAppStore((s) => s.showToast);
  const [saving, setSaving] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);

  async function save({ away, back }: { away: Lesson[]; back: Lesson[] }): Promise<boolean> {
    if (saving) return false;
    setSaving(true);
    setProblems([]);
    const failed: string[] = [];
    const steps = [
      ...away.map((l) => ({ l, run: () => recordAbsence(l.childId, l.cls.id, l.date) })),
      ...back.flatMap((l) => (l.notice ? [{ l, run: () => withdrawAbsence(l.notice!.id) }] : [])),
    ];
    for (const { l, run } of steps) {
      try {
        const { error } = await run();
        if (error) failed.push(`${whenOf(l)}: ${whyNot(error)}.`);
      } catch {
        failed.push(`${whenOf(l)}: ${whyNot({ message: "" })}.`);
      }
    }
    await reload();
    setSaving(false);
    setProblems(failed);
    if (failed.length === 0) {
      const only = away.length === 0 && back.length > 0 ? `${back[0].child} is coming` : "The school can see it";
      showToast(`Saved. ${only}.`, "success");
    } else if (failed.length < steps.length) {
      showToast("Some lessons were not saved.", "error");
    }
    return failed.length === 0;
  }

  return { saving, problems, save, clear: () => setProblems([]) };
}

export type Absence = ReturnType<typeof useAbsence>;
