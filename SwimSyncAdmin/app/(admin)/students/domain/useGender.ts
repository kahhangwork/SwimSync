
import { useState } from "react";
import * as rpc from "../dao/students.rpc";
import type { Gender } from "@/lib/gender";
import type { StudentRow } from "../types";

export function pickerValue(stored: string | null): Gender | "" {
  return stored === "male" || stored === "female" ? stored : "";
}

export function useGender(reload: () => Promise<void>) {
  const [genderFor, setGenderFor] = useState<StudentRow | null>(null);
  const [gender, setGender] = useState<Gender | "">("");
  const [genderBusy, setGenderBusy] = useState(false);
  const [genderError, setGenderError] = useState<string | null>(null);

  function openGender(student: StudentRow) {
    setGenderFor(student);
    setGender(pickerValue(student.gender));
    setGenderError(null);
  }

  async function handleSaveGender() {
    if (!genderFor || !gender) return;
    setGenderBusy(true);
    setGenderError(null);
    const { error } = await rpc.setStudentGender(genderFor.id, gender);
    setGenderBusy(false);
    if (error) {
      setGenderError(error.message);
      return;
    }
    setGenderFor(null);
    await reload();
  }

  return {
    genderFor,
    gender,
    setGender,
    genderBusy,
    genderError,
    openGender,
    close: () => setGenderFor(null),
    handleSaveGender,
  };
}

export type GenderState = ReturnType<typeof useGender>;
