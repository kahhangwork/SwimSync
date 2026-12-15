
import type { EmailDeliveryState } from "../types";

export type ResendBlockedReason =
  | "already-emailed"
  | "sending"
  | "not-your-business"
  | "already-applied"
  | "reversed";

export type EmailPill = "not-emailed" | "sending" | "may-have-sent";

export type CreditNoteEmailView = {
  pill: EmailPill | null;
  canResend: boolean;
  blockedReason: ResendBlockedReason | null;
};

export function creditNoteEmailView(
  note: {
    emailState: EmailDeliveryState;
    status: string;
    appliedToInvoiceId: string | null;
    hasApplications: boolean;
    tenantId: string;
  },
  viewer: {
    role: string | null;
    tenantId: string | null;
    adminDisabled: boolean;
  },
): CreditNoteEmailView {
  if (note.status === "reversed") {
    return { pill: null, canResend: false, blockedReason: "reversed" };
  }

  if (note.emailState === "SENT") {
    return { pill: null, canResend: false, blockedReason: "already-emailed" };
  }

  if (note.emailState === "SENDING") {
    return { pill: "sending", canResend: false, blockedReason: "sending" };
  }

  const pill: EmailPill = note.emailState === "MAY_HAVE_SENT" ? "may-have-sent" : "not-emailed";

  const isTenantAdminOfNote =
    viewer.role === "tenant_admin" &&
    !viewer.adminDisabled &&
    viewer.tenantId !== null &&
    viewer.tenantId === note.tenantId;
  if (!isTenantAdminOfNote) {
    return { pill, canResend: false, blockedReason: "not-your-business" };
  }

  if (note.appliedToInvoiceId !== null || note.status !== "available" || note.hasApplications) {
    return { pill, canResend: false, blockedReason: "already-applied" };
  }

  return { pill, canResend: true, blockedReason: null };
}

export function emailPillLabel(pill: EmailPill): string {
  switch (pill) {
    case "not-emailed":
      return "Not emailed";
    case "sending":
      return "Sending…";
    case "may-have-sent":
      return "May have been sent — Resend anyway?";
  }
}

export function resendBlockedLabel(reason: ResendBlockedReason): string {
  switch (reason) {
    case "already-emailed":
      return "Emailed";
    case "sending":
      return "Sending…";
    case "not-your-business":
      return "Another business";
    case "already-applied":
      return "Credit already used";
    case "reversed":
      return "Credit voided";
  }
}
