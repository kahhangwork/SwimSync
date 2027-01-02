import { contactNumber, phoneError } from "@/lib/contactPhone";
import { useRef, useState } from "react";
import { blankToNull } from "@/lib/sgPhone";
import * as repo from "../dao/students.repo";
import * as rpc from "../dao/students.rpc";
import type { ContactParentRow, ContactSelectRow } from "../dao/students.repo";
import type { StudentRow } from "../types";

export type ContactParent = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
};

export type ParentEdit = { name: string; phone: string };

export function useContact(reload: () => Promise<void>) {
  const [contactFor, setContactFor] = useState<StudentRow | null>(null);
  const [contactLoading, setContactLoading] = useState(false);
  const [contactClaimed, setContactClaimed] = useState(false);
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactParents, setContactParents] = useState<ContactParent[]>([]);
  const [parentEdits, setParentEdits] = useState<Record<string, ParentEdit>>({});
  const [parentBusy, setParentBusy] = useState<string | null>(null);
  const [parentError, setParentError] = useState<{ id: string; message: string } | null>(null);
  const [parentSaved, setParentSaved] = useState<string | null>(null);
  const [confirmUnlink, setConfirmUnlink] = useState<string | null>(null);
  const [pendingClaims, setPendingClaims] = useState(0);
  const [contactBusy, setContactBusy] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactLoadFailed, setContactLoadFailed] = useState(false);
  const initialPhone = useRef<string | null>(null);
  const contactRequestFor = useRef<string | null>(null);

  async function openContact(student: StudentRow) {
    setContactFor(student);
    setContactLoading(true);
    setContactLoadFailed(false);
    setContactClaimed(false);
    setContactError(null);
    setContactParents([]);
    setParentEdits({});
    setParentBusy(null);
    setParentError(null);
    setParentSaved(null);
    setConfirmUnlink(null);
    setPendingClaims(0);
    setContactName("");
    setContactPhone("");
    setContactEmail("");
    contactRequestFor.current = student.id;

    const { data, error } = await repo.fetchStudentContact(student.id);

    if (contactRequestFor.current !== student.id) return;

    if (error || !data) {
      setContactLoading(false);
      setContactLoadFailed(true);
      setContactError("Could not load this child's contact details.");
      return;
    }

    const row: ContactSelectRow = data;
    const parents = (row.parent_students ?? []).map((ps) => ps.parents).filter(Boolean) as ContactParentRow[];
    const claimed = parents.length > 0;
    setContactClaimed(claimed);

    if (claimed) {
      const shown = parents.map((p) => ({
        id: p.id,
        full_name: p.profiles?.full_name ?? null,
        email: p.profiles?.email ?? null,
        phone: p.profiles?.phone ?? null,
      }));
      setContactParents(shown);
      setParentEdits(
        Object.fromEntries(shown.map((p) => [p.id, { name: p.full_name ?? "", phone: p.phone ?? "" }])),
      );
      setContactLoading(false);
      return;
    }

    setContactName(row.provisional_contact_name ?? "");
    initialPhone.current = row.provisional_contact_phone;
    setContactPhone(initialPhone.current ?? "");
    setContactEmail(row.provisional_contact_email ?? "");

    const { count, error: claimError } = await repo.countPendingClaims(student.id);

    if (contactRequestFor.current !== student.id) return;

    if (claimError || count === null) {
      setContactLoading(false);
      setContactLoadFailed(true);
      setContactError(
        "Could not check whether a parent is claiming this child, so editing is locked. Reopen to try again.",
      );
      return;
    }

    setPendingClaims(count);
    setContactLoading(false);
  }

  async function handleSaveContact() {
    if (!contactFor) return;
    const nextPhone = contactPhone === initialPhone.current ? contactPhone : contactNumber(contactPhone);
    if (contactPhone.trim() && !nextPhone) return setContactError(phoneError);
    setContactBusy(true);
    setContactError(null);

    const { error } = await repo.updateStudentContact(contactFor.id, {
      provisional_contact_name: blankToNull(contactName),
      provisional_contact_phone: blankToNull(nextPhone, initialPhone.current),
      provisional_contact_email: blankToNull(contactEmail),
    });

    setContactBusy(false);
    if (error) {
      setContactError(`Could not save the contact details. ${error.message}`);
      return;
    }
    setContactFor(null);
    await reload();
  }

  function setParentField(parentId: string, field: keyof ParentEdit, value: string) {
    setParentEdits((e) => ({ ...e, [parentId]: { ...e[parentId], [field]: value } }));
    setParentSaved(null);
  }

  async function saveParent(parentId: string) {
    const edit = parentEdits[parentId];
    if (!edit) return;
    if (edit.name.trim() === "") {
      setParentError({ id: parentId, message: "Enter the parent's name." });
      return;
    }
    const previous = contactParents.find((p) => p.id === parentId)?.phone;
    const nextPhone = edit.phone === previous ? previous : contactNumber(edit.phone);
    if (edit.phone.trim() && !nextPhone) return setParentError({ id: parentId, message: phoneError });
    setParentBusy(parentId);
    setParentError(null);
    setParentSaved(null);
    const { error } = await rpc.setParentContact(parentId, edit.name.trim(), blankToNull(nextPhone, previous));
    setParentBusy(null);
    if (error) {
      setParentError({ id: parentId, message: error.message });
      return;
    }
    setContactParents((ps) =>
      ps.map((p) =>
        p.id === parentId ? { ...p, full_name: edit.name.trim(), phone: blankToNull(nextPhone, previous) } : p,
      ),
    );
    setParentSaved(parentId);
    await reload();
  }

  async function unlinkParent(parentId: string) {
    const student = contactFor;
    if (!student) return;
    setParentBusy(parentId);
    setParentError(null);
    const { error } = await rpc.unlinkParentFromStudent(parentId, student.id);
    setParentBusy(null);
    setConfirmUnlink(null);
    if (error) {
      setParentError({ id: parentId, message: error.message });
      return;
    }
    await reload();
    await openContact(student);
  }

  return {
    contactFor,
    contactLoading,
    contactClaimed,
    contactName,
    setContactName,
    contactPhone,
    setContactPhone,
    contactEmail,
    setContactEmail,
    contactParents,
    parentEdits,
    setParentField,
    parentBusy,
    parentError,
    parentSaved,
    confirmUnlink,
    setConfirmUnlink,
    saveParent,
    unlinkParent,
    pendingClaims,
    contactBusy,
    contactError,
    contactLoadFailed,
    openContact,
    close: () => setContactFor(null),
    handleSaveContact,
  };
}

export type ContactState = ReturnType<typeof useContact>;
