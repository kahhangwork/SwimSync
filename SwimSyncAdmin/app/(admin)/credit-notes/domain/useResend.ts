import { useState, type Dispatch, type SetStateAction } from "react";
import * as rpc from "../dao/creditNotes.rpc";
import type { CreditNoteRow, EmailDeliveryState } from "../types";
import { resendReasonLabel } from "./creditNoteRows";

export function useResend(setNotes: Dispatch<SetStateAction<CreditNoteRow[]>>) {
  const [resending, setResending] = useState<Set<string>>(new Set());
  const [resendError, setResendError] = useState<Record<string, string>>({});

  const setState = (noteId: string, email_state: EmailDeliveryState) =>
    setNotes((prev) =>
      prev.map((n) =>
        n.id !== noteId
          ? n
          : {
              ...n,
              email_state,
              email_sent_at:
                email_state === "SENT" ? n.email_sent_at ?? new Date().toISOString() : n.email_sent_at,
            }
      )
    );

  async function resend(noteId: string, prior: EmailDeliveryState) {
    setResending((prev) => new Set(prev).add(noteId));
    setResendError((prev) => {
      const { [noteId]: _drop, ...rest } = prev;
      return rest;
    });
    setState(noteId, "SENDING");

    const { data, error } = await rpc.resendCreditNoteEmail(noteId);

    setResending((prev) => {
      const next = new Set(prev);
      next.delete(noteId);
      return next;
    });

    const sent = (data as { sent?: number } | null)?.sent ?? 0;
    const reason = (data as { reason?: string } | null)?.reason;

    if (reason === "nothing to send") {
      setState(noteId, "SENT");
      return;
    }
    if (reason === "sending") return;

    if (error || sent < 1) {
      setState(noteId, prior);
      setResendError((prev) => ({
        ...prev,
        [noteId]: reason
          ? resendReasonLabel(reason)
          : error?.message ?? "Not sent.",
      }));
      return;
    }
    setState(noteId, "SENT");
  }

  return { resending, resendError, resend };
}
