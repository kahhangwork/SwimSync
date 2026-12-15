"use client";


import { useState } from "react";
import { assignSessionCoach } from "../dao/lessonDetail.rpc";
import { deleteSessionCoach } from "../dao/lessonDetail.repo";
import type { ClassInfo, CoachOpt } from "../types";

export function useSubstitute(input: {
  classId: string;
  date: string;
  cls: ClassInfo | null;
  coaches: CoachOpt[];
  termsCoachId: string | null;
  attr: { subRowId: string | null } | null;
  reload: () => void;
}) {
  const { classId, date, cls, coaches, termsCoachId, attr, reload } = input;
  const [coachPick, setCoachPick] = useState("");
  const [coachBusy, setCoachBusy] = useState(false);
  const [coachMsg, setCoachMsg] = useState<string | null>(null);

  const excludedCoachId = termsCoachId ?? cls?.coach_id ?? null;
  const classCoachName = coaches.find((c) => c.id === excludedCoachId)?.name ?? "the class's coach";
  const substituteOptions = coaches.filter((c) => c.id !== excludedCoachId);

  async function assignCoach() {
    if (!coachPick) return;
    setCoachBusy(true);
    setCoachMsg(null);
    const { error } = await assignSessionCoach(classId, date, coachPick);
    setCoachBusy(false);
    if (error) {
      setCoachMsg(`Could not assign: ${error.message}`);
      return;
    }
    setCoachPick("");
    reload();
  }
  async function removeCover() {
    if (!attr?.subRowId) return;
    setCoachBusy(true);
    const { error } = await deleteSessionCoach(attr.subRowId);
    setCoachBusy(false);
    if (error) {
      setCoachMsg(`Could not remove: ${error.message}`);
      return;
    }
    reload();
  }

  return { coachPick, setCoachPick, coachBusy, coachMsg, classCoachName, substituteOptions, assignCoach, removeCover };
}

export type SubstituteState = ReturnType<typeof useSubstitute>;
