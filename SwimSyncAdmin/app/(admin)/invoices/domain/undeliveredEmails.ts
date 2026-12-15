
import type { UndeliveredSelectRow } from "../dao/invoices.repo";

export type UndeliveredEmail = {
  invoiceId: string;
  billingMonth: string;
  reference: string | null;
  parentName: string;
  claimedAt: string;
};

export function toUndeliveredEmail(row: UndeliveredSelectRow): UndeliveredEmail {
  const parent = Array.isArray(row.parents) ? row.parents[0] : row.parents;
  const profile = Array.isArray(parent?.profiles) ? parent.profiles[0] : parent?.profiles;
  return {
    invoiceId: row.id,
    billingMonth: row.billing_month,
    reference: row.reference_number ?? null,
    parentName: profile?.full_name ?? "—",
    claimedAt: row.invoice_email_claimed_at!,
  };
}

export function groupByMonth(list: UndeliveredEmail[]): Map<string, UndeliveredEmail[]> {
  const out = new Map<string, UndeliveredEmail[]>();
  for (const e of list) {
    const bucket = out.get(e.billingMonth);
    if (bucket) bucket.push(e);
    else out.set(e.billingMonth, [e]);
  }
  return out;
}

export function mayNotHaveArrivedLabel(n: number): string {
  return `${n} invoice email${n === 1 ? "" : "s"} may not have arrived`;
}

export function resendInvoiceReasonLabel(reason: string): string {
  switch (reason) {
    case "sending":
      return "Already being sent — check again in a few minutes.";
    case "tenant suspended":
      return "This business is suspended, so no email was sent.";
    case "no_recipient":
      return "This parent has no email address.";
    case "no_api_key":
      return "Email is not configured on the server.";
    case "rejected":
      return "The email service refused it.";
    case "server_error":
    case "threw":
    case "key_in_flight":
      return "The email service did not confirm it. It may still arrive — check again later.";
    default:
      return `Not sent (${reason}).`;
  }
}
