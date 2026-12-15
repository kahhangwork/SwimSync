
export type CreditNoteVoidBlockedReason =
  | "reversed"
  | "not-your-business";

export type CreditNoteVoidView = {
  canVoid: boolean;
  isDrawn: boolean;
  blockedReason: CreditNoteVoidBlockedReason | null;
};

export function creditNoteVoidView(
  note: {
    status: string;
    hasLiveApplications: boolean;
    tenantId: string;
  },
  viewer: {
    role: string | null;
    tenantId: string | null;
    adminDisabled: boolean;
  },
): CreditNoteVoidView {
  if (note.status === "reversed") {
    return { canVoid: false, isDrawn: false, blockedReason: "reversed" };
  }

  const isTenantAdminOfNote =
    viewer.role === "tenant_admin" &&
    !viewer.adminDisabled &&
    viewer.tenantId !== null &&
    viewer.tenantId === note.tenantId;
  if (!isTenantAdminOfNote) {
    return { canVoid: false, isDrawn: false, blockedReason: "not-your-business" };
  }

  return { canVoid: true, isDrawn: note.hasLiveApplications, blockedReason: null };
}

export function voidConfirmMessage(
  isDrawn: boolean,
  amount: number,
  reference: string,
): string {
  const amt = `S$${amount.toFixed(2)}`;
  if (isDrawn) {
    return (
      `Void ${reference}? This removes ${amt} of credit that was already applied to ` +
      `an invoice, which becomes OUTSTANDING again — the parent will owe it. This cannot ` +
      `be undone; the parent is not emailed automatically, so tell them yourself.`
    );
  }
  return (
    `Void ${reference}? This removes ${amt} of unused credit from the parent's balance. ` +
    `This cannot be undone.`
  );
}
