
import { useRef, useState } from "react";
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
  const wanted = useRef<string | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteResult, setInviteResult] = useState<string | null>(null);
  const [inviteSent, setInviteSent] = useState(false);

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
    wanted.current = student.id;
    setInviting(student);
    setEmail("");
    setInviteResult(null);
    void knownEmail(student.id).then((known) => {
      if (known && wanted.current === student.id) setEmail(known);
    });
  }

  function setInviteEmail(typed: string) {
    wanted.current = null;
    setEmail(typed);
  }

  function close() {
    wanted.current = null;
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
