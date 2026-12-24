"use client";


import { useRef, useState } from "react";
import { personLabels } from "@/lib/personLabels";
import { activeCoachesOn } from "@/lib/sessionRoster";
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
  const pending = useRef(false);
  const [coachBusy, setCoachBusy] = useState(false);
  const [coachMsg, setCoachMsg] = useState<string | null>(null);

  const excludedCoachId = termsCoachId ?? cls?.coach_id ?? null;
  const classCoachName = coaches.find((c) => c.id === excludedCoachId)?.name ?? "the class's coach";
  const labels = personLabels(coaches);
  const substituteOptions = activeCoachesOn(coaches, date).filter((c) => c.id !== excludedCoachId).map((c) => ({ id: c.id, name: labels.get(c.id) ?? c.name }));

  async function changeCover(action: "assign" | "remove", send: () => PromiseLike<{ error: { message: string } | null }>) {
    if (pending.current) return;
    pending.current = true;
    setCoachBusy(true);
    if (action === "assign") setCoachMsg(null);
    try {
      const { error } = await send();
      if (error) {
        setCoachMsg(`Could not ${action}: ${error.message}`);
        return;
      }
    } catch {
      setCoachMsg("Connection lost. Reload to check the substitute before trying again.");
      return;
    } finally {
      pending.current = false;
      setCoachBusy(false);
    }
    if (action === "assign") setCoachPick("");
    reload();
  }
  async function assignCoach() {
    if (coachPick) await changeCover("assign", () => assignSessionCoach(classId, date, coachPick));
  }
  async function removeCover() {
    const id = attr?.subRowId;
    if (id) await changeCover("remove", () => deleteSessionCoach(id));
  }

  return { coachPick, setCoachPick, coachBusy, coachMsg, classCoachName, substituteOptions, assignCoach, removeCover };
}

export type SubstituteState = ReturnType<typeof useSubstitute>;
