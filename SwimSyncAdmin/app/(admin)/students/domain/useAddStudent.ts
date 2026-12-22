
import { contactNumber, phoneError } from "@/lib/contactPhone";
import { useEffect, useState } from "react";
import { choiceError, type ClassChoice } from "@/lib/classChoices";
import { useStartsOn } from "@/components/StartsOnField";
import * as rpc from "../dao/students.rpc";
import type { RosterCandidate } from "./rosterDuplicates";
import type { Gender } from "@/lib/gender";

export function useAddStudent(tenantId: string | null, reload: () => Promise<void>, classOptions: readonly ClassChoice[]) {
  const [addOpen, setAddOpen] = useState(false);
  const [addName, setAddName] = useState("");
  const [addDob, setAddDob] = useState("");
  const [addClassId, setAddClassId] = useState("");
  const [addPhone, setAddPhone] = useState("");
  const [addEmail, setAddEmail] = useState("");
  const [addGender, setAddGender] = useState<Gender | "">("");
  const [addBusy, setAddBusy] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [addDupCandidates, setAddDupCandidates] = useState<RosterCandidate[]>([]);
  const [addConfirmed, setAddConfirmed] = useState(false);
  const start = useStartsOn(addClassId || null);

  useEffect(() => {
    setAddConfirmed(false);
    setAddDupCandidates([]);
  }, [addName, addPhone, addDob]);

  function resetAddForm() {
    setAddName("");
    setAddDob("");
    setAddClassId("");
    setAddPhone("");
    setAddEmail("");
    setAddGender("");
    setAddDupCandidates([]);
    setAddConfirmed(false);
    setAddError(null);
    start.reset();
  }

  function open() {
    resetAddForm();
    setAddOpen(true);
  }

  function close() {
    setAddOpen(false);
    resetAddForm();
  }

  async function handleAddStudent() {
    const name = addName.trim();
    if (!name || !addClassId || !addPhone.trim() || !addGender) return;
    const classError = choiceError(classOptions, addClassId);
    if (classError) return setAddError(classError);
    if (start.holdForConfirmation()) return;
    if (addPhone.trim() && !contactNumber(addPhone)) return setAddError(phoneError);
    setAddBusy(true);
    setAddError(null);

    if (!addConfirmed) {
      try {
        const { data, error } = await rpc.findRosterDuplicates({
          p_tenant_id: tenantId,
          p_full_name: name,
          p_phone: contactNumber(addPhone)?.trim() || null,
          p_dob: addDob || null,
        });
        if (!error && Array.isArray(data) && data.length > 0) {
          setAddDupCandidates(data as RosterCandidate[]);
          setAddConfirmed(true);
          setAddBusy(false);
          return;
        }
      } catch {
      }
    }

    const { error } = await rpc.addUnclaimedStudent({
      p_class_id: addClassId,
      p_full_name: name,
      p_kind: "ongoing",
      p_date_of_birth: addDob || null,
      p_contact_phone: contactNumber(addPhone)?.trim() || null,
      p_contact_email: addEmail.trim() || null,
      p_starts_on: start.startsOnParam(),
      p_gender: addGender,
    });

    setAddBusy(false);
    if (error) {
      setAddError(error.message);
      return;
    }

    setAddOpen(false);
    resetAddForm();
    await reload();
  }

  return {
    addOpen,
    addName,
    setAddName,
    addDob,
    setAddDob,
    addClassId,
    setAddClassId,
    addPhone,
    setAddPhone,
    addEmail,
    setAddEmail,
    addGender,
    setAddGender,
    addBusy,
    addError,
    addDupCandidates,
    addConfirmed,
    start,
    open,
    close,
    handleAddStudent,
  };
}

export type AddStudentState = ReturnType<typeof useAddStudent>;
