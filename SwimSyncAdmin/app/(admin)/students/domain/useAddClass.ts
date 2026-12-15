
import { useState } from "react";
import * as repo from "../dao/students.repo";
import { setEnrolmentStart } from "@/lib/enrolmentStart.rpc";
import { useStartsOn } from "@/components/StartsOnField";
import type { StudentRow } from "../types";

export function useAddClass(reload: () => Promise<void>) {
  const [addClassFor, setAddClassFor] = useState<StudentRow | null>(null);
  const [addClassChoice, setAddClassChoice] = useState("");
  const [addClassBusy, setAddClassBusy] = useState(false);
  const [addClassError, setAddClassError] = useState<string | null>(null);
  const [classOptions, setClassOptions] = useState<{ id: string; title: string }[]>([]);
  const start = useStartsOn(addClassChoice || null);

  async function loadClasses() {
    const { data } = await repo.fetchActiveClasses();
    setClassOptions((data ?? []) as { id: string; title: string }[]);
  }

  function openAddClass(student: StudentRow) {
    setAddClassFor(student);
    setAddClassChoice("");
    setAddClassError(null);
    start.reset();
    loadClasses();
  }

  async function handleAddClass() {
    if (!addClassFor || !addClassChoice) return;
    if (start.holdForConfirmation()) return;
    setAddClassBusy(true);
    setAddClassError(null);

    const { error } = await setEnrolmentStart(
      addClassFor.id,
      addClassChoice,
      start.startsOnParam(),
      "add"
    );

    setAddClassBusy(false);
    if (error) {
      setAddClassError(error.message);
      return;
    }
    setAddClassFor(null);
    await reload();
  }

  return {
    addClassFor,
    addClassChoice,
    setAddClassChoice,
    addClassBusy,
    addClassError,
    classOptions,
    start,
    loadClasses,
    openAddClass,
    close: () => setAddClassFor(null),
    handleAddClass,
  };
}

export type AddClassState = ReturnType<typeof useAddClass>;
