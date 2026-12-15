
import { useState } from "react";
import * as api from "../dao/students.api";
import type { StudentRow } from "../types";

export function useInvite(reload: () => Promise<void>) {
  const [inviting, setInviting] = useState<StudentRow | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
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
    setInviting(student);
    setInviteEmail("");
    setInviteResult(null);
  }

  function close() {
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
