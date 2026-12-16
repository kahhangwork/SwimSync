
import { useState } from "react";
import type { FamilyChild } from "@/lib/studentStatus";
import * as rpc from "../dao/students.rpc";
import type { EnrolledClass, StudentRow } from "../types";

export type PendingStatusChange = {
  student: StudentRow;
  mode: "remove" | "inactive";
  cls?: EnrolledClass;
};

export function useStudentStatus(reload: () => Promise<void>) {
  const [pending, setPending] = useState<PendingStatusChange | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [family, setFamily] = useState<FamilyChild[]>([]);
  const [takeSiblings, setTakeSiblings] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  async function openInactive(student: StudentRow) {
    setTakeSiblings(false);
    setFamily([]);
    setPending({ student, mode: "inactive" });
    const { children } = await rpc.familyActiveChildren(student.id);
    setFamily(children);
  }

  function openRemove(student: StudentRow, cls: EnrolledClass) {
    setPending({ student, mode: "remove", cls });
  }

  const siblings = family.filter((c) => !c.is_self);
  const lastActive = family.length > 0 && (siblings.length === 0 || takeSiblings);

  async function handleStatusChange(
    student: StudentRow,
    mode: "remove" | "inactive",
    cls?: EnrolledClass
  ) {
    if (mode === "remove" && !cls) {
      setActionError("Which class? Press the × on the class to remove.");
      return;
    }
    setBusyId(student.id);
    setActionError(null);
    setFlash(null);
    const ids =
      mode === "inactive" && takeSiblings
        ? family.map((c) => c.student_id)
        : [student.id];
    const { error } =
      mode === "inactive"
        ? await rpc.setStudentsActive(ids, false)
        : await rpc.removeFromClass(student.id, cls!.id);
    setBusyId(null);
    setPending(null);
    if (error) {
      setActionError(`Could not update ${student.full_name}: ${error}`);
      return;
    }
    if (mode === "inactive") {
      const names =
        ids.length > 1
          ? family.filter((c) => ids.includes(c.student_id)).map((c) => c.full_name)
          : [student.full_name];
      const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
      setFlash(`${list} set inactive. Find them under the Inactive filter.`);
    }
    await reload();
  }

  async function setActive(student: StudentRow) {
    setBusyId(student.id);
    setActionError(null);
    setFlash(null);
    const { error } = await rpc.setStudentsActive([student.id], true);
    setBusyId(null);
    if (error) {
      setActionError(`Could not update ${student.full_name}: ${error}`);
      return;
    }
    setFlash(`${student.full_name} set active, in no class yet. Add them to one from Actions.`);
    await reload();
  }

  return {
    pending,
    busyId,
    family,
    siblings,
    takeSiblings,
    setTakeSiblings,
    lastActive,
    actionError,
    flash,
    dismissFlash: () => setFlash(null),
    openInactive,
    openRemove,
    setActive,
    close: () => setPending(null),
    handleStatusChange,
  };
}

export type StudentStatusState = ReturnType<typeof useStudentStatus>;
