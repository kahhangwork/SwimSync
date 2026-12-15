
import { useState } from "react";
import * as rpc from "../dao/students.rpc";
import type { StudentRow } from "../types";

export function useDob(reload: () => Promise<void>) {
  const [dobFor, setDobFor] = useState<StudentRow | null>(null);
  const [dob, setDob] = useState("");
  const [dobBusy, setDobBusy] = useState(false);
  const [dobError, setDobError] = useState<string | null>(null);

  function openDob(student: StudentRow) {
    setDobFor(student);
    setDob(student.date_of_birth ?? "");
    setDobError(null);
  }

  async function handleSaveDob() {
    if (!dobFor) return;
    setDobBusy(true);
    setDobError(null);
    const { error } = await rpc.setStudentDateOfBirth(dobFor.id, dob === "" ? null : dob);
    setDobBusy(false);
    if (error) {
      setDobError(error.message);
      return;
    }
    setDobFor(null);
    await reload();
  }

  return {
    dobFor,
    dob,
    setDob,
    dobBusy,
    dobError,
    openDob,
    close: () => setDobFor(null),
    handleSaveDob,
  };
}

export type DobState = ReturnType<typeof useDob>;
