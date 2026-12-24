
import { useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import * as api from "../dao/students.api";
import { fetchStudentContact } from "../dao/students.repo";
import type { StudentRow } from "../types";

async function knownEmail(studentId: string): Promise<string | null> {
  try {
    const { data } = await fetchStudentContact(studentId);
    return data?.provisional_contact_email ?? null;
  } catch {
    return null;
  }
}

export function useInvite(reload: () => Promise<void>) {
  const [inviting, setInviting] = useState<StudentRow | null>(null);
  const [inviteEmail, setEmail] = useState("");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteResult, setInviteResult] = useState<string | null>(null);
  const [inviteSent, setInviteSent] = useState(false);
  const prefill = useGuardedLoad(async (isStale, studentId: string | null) => {
    const known = studentId && (await knownEmail(studentId));
    if (known && !isStale()) setEmail(known);
  });

  async function handleInviteParent() {
    if (!inviting) return;
    setInviteBusy(true);
    setInviteResult(null);
    setInviteSent(false);

    try {
      const { ok, json } = await api.inviteParent(inviting.id, inviteEmail.trim());
      if (!ok) {
        setInviteResult(`Error: ${json.error ?? "invite failed"}`);
      } else if (json.emailed) {
        setInviteResult(
          json.message ?? `Invite sent to ${inviteEmail.trim()}.`
        );
        setInviteSent(true);
        await reload();
      } else if (json.alreadyRegistered) {
        setInviteResult(json.message);
        setInviteSent(true);
        await reload();
      } else {
        setInviteResult(
          `No email was sent (no mail key configured). Send them this link yourself: ${json.invite_link}`
        );
        await reload();
      }
    } catch (e) {
      setInviteResult(`Error: ${String(e)}`);
    }
    setInviteBusy(false);
  }

  function open(student: StudentRow) {
    setInviting(student);
    setEmail("");
    setInviteResult(null);
    void prefill(student.id);
  }

  function setInviteEmail(typed: string) {
    void prefill(null);
    setEmail(typed);
  }

  function close() {
    void prefill(null);
    setInviting(null);
    setInviteSent(false);
    setInviteResult(null);
  }

  return {
    inviting,
    inviteEmail,
    setInviteEmail,
    inviteBusy,
    inviteResult,
    inviteSent,
    open,
    close,
    handleInviteParent,
  };
}

export type InviteState = ReturnType<typeof useInvite>;
