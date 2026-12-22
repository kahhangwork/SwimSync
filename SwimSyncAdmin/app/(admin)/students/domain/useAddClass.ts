
import { useState } from "react";
import * as repo from "../dao/students.repo";
import { setEnrolmentStart } from "@/lib/enrolmentStart.rpc";
import { choiceError, classChoices, type ClassChoice } from "@/lib/classChoices";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { useStartsOn } from "@/components/StartsOnField";
import type { StudentRow } from "../types";

export function useAddClass(reload: () => Promise<void>) {
  const [addClassFor, setAddClassFor] = useState<StudentRow | null>(null);
  const [addClassChoice, setAddClassChoice] = useState("");
  const [addClassBusy, setAddClassBusy] = useState(false);
  const [addClassError, setAddClassError] = useState<string | null>(null);
  const [classOptions, setClassOptions] = useState<ClassChoice[]>([]);
  const [classesLoading, setClassesLoading] = useState(false);
  const [classLoadError, setClassLoadError] = useState<string | null>(null);
  const start = useStartsOn(addClassChoice || null);

  const loadClasses = useGuardedLoad(async isStale => {
    setClassOptions([]);
    setClassLoadError(null);
    setClassesLoading(true);
    try {
      const classes = await repo.fetchActiveClasses();
      if (isStale()) return;
      setClassOptions(classChoices(classes));
    } catch {
      if (isStale()) return;
      setClassLoadError("Could not load the classes. Close this form and open it again.");
    } finally {
      if (!isStale()) setClassesLoading(false);
    }
  });

  function openAddClass(student: StudentRow) {
    setAddClassFor(student);
    setAddClassChoice("");
    setAddClassError(null);
    start.reset();
    void loadClasses();
  }

  async function handleAddClass() {
    if (!addClassFor || !addClassChoice) return;
    const classError = choiceError(classOptions, addClassChoice);
    if (classError) return setAddClassError(classError);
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
    classLoadError,
    classesLoading,
    start,
    loadClasses,
    openAddClass,
    close: () => setAddClassFor(null),
    handleAddClass,
  };
}

export type AddClassState = ReturnType<typeof useAddClass>;
