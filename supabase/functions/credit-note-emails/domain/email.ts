
import { postResendEmail } from "../dao/resend.ts";

export type CreditNoteEmailData = {
  parentName: string;
  businessName: string;
  logoUrl: string | null;
  referenceNumber: string;
  amount: number;
  creditBalance: number;
  studentName: string;
  classTitle: string;
  sessionDate: string;
  reason: string | null;
};

export type SendOutcome =
  | "no_api_key"
  | "no_recipient"
  | "rejected"
  | "key_reused"
  | "key_in_flight"
  | "server_error"
  | "threw"
  | "ok";

export type SendResult = { sent: boolean; outcome: SendOutcome; reason?: string };


export type EmailMode = "session" | "note";

export function authorizeCreditNoteEmail(
  mode: EmailMode,
  caller: {
    isMainOnSession: boolean;
    isAdminOfSessionTenant: boolean;
    isTenantAdminOfNoteTenant: boolean;
  },
): boolean {
  switch (mode) {
    case "session":
      return caller.isMainOnSession || caller.isAdminOfSessionTenant;
    case "note":
      return caller.isTenantAdminOfNoteTenant;
  }
}

export function isSendableNote(note: {
  status: string;
  appliedToInvoiceId: string | null;
  hasApplications: boolean;
}): boolean {
  if (note.appliedToInvoiceId !== null) return false;
  if (note.status !== "available") return false;
  if (note.hasApplications) return false;
  return true;
}

export function canEmailForTenant(t: { suspended: boolean }): boolean {
  return !t.suspended;
}

export type SettleAction =
  | "sent"
  | "release"
  | "keep";

export function settleActionFor(outcome: SendOutcome): SettleAction {
  switch (outcome) {
    case "ok":
    case "key_reused":
      return "sent";
    case "no_api_key":
    case "no_recipient":
    case "rejected":
      return "release";
    case "key_in_flight":
    case "server_error":
    case "threw":
      return "keep";
  }
}

export function outcomeForStatus(status: number, body: string): SendOutcome {
  if (status >= 500) return "server_error";
  if (status === 409) {
    let name: unknown = null;
    try {
      name = (JSON.parse(body) as { name?: unknown })?.name;
    } catch {
    }
    if (name === "invalid_idempotent_request") return "key_reused";
    if (name === "concurrent_idempotent_requests") return "key_in_flight";
  }
  return "rejected";
}


const DEFAULT_APP_URL = "https://app.swimchapter.com";

export function money(n: number): string {
  return `S$${Number(n).toFixed(2)}`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sept", "Oct", "Nov", "Dec",
];
export function formatDate(dateStr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return dateStr;
  const month = MONTHS_SHORT[Number(m[2]) - 1];
  if (!month) return dateStr;
  return `${Number(m[3])} ${month} ${m[1]}`;
}

function shell(businessName: string, logoUrl: string | null | undefined, body: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fafafa;padding:32px 0;font-family:Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <tr>
    <td align="center">
      <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #e5e5e5;border-radius:8px;">
        <tr>
          <td style="padding:24px 32px;border-bottom:1px solid #f0f0f0;">
            ${
              logoUrl
                ? `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(businessName)}" height="28" style="height:28px;vertical-align:middle;border:0;" />`
                : `<span style="color:#0a0a0a;font-size:16px;font-weight:600;">${escapeHtml(businessName)}</span>`
            }
          </td>
        </tr>
        <tr>
          <td style="padding:32px;">${body}</td>
        </tr>
        <tr>
          <td style="padding:16px 32px;border-top:1px solid #f0f0f0;">
            <p style="margin:0;font-size:12px;color:#6b6b6b;">Sent via SwimChapter · <a href="${DEFAULT_APP_URL}" style="color:#6b6b6b;">app.swimchapter.com</a></p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>`;
}

export function buildCreditNoteSubject(d: CreditNoteEmailData): string {
  return `${money(d.amount)} credited to your ${d.businessName} account — ${d.referenceNumber}`;
}

export function buildCreditNoteHtml(d: CreditNoteEmailData): string {
  const reasonLine = d.reason
    ? `<p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#525252;">
         Reason given: ${escapeHtml(d.reason)}
       </p>`
    : "";

  return shell(
    d.businessName,
    d.logoUrl,
    `<h1 style="margin:0 0 12px;font-size:24px;font-weight:600;line-height:1.2;letter-spacing:-0.02em;color:#0a0a0a;">A lesson has been credited back</h1>
     <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#525252;">
       Hi ${escapeHtml(d.parentName)}, ${escapeHtml(d.businessName)} has corrected a
       lesson that was already invoiced, so its cost has been credited back to you.
     </p>
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
            style="margin:0 0 20px;font-size:14px;color:#0a0a0a;border-collapse:collapse;">
       <tr>
         <td style="padding:8px 0;color:#525252;">Lesson</td>
         <td style="padding:8px 0;text-align:right;">
           ${escapeHtml(d.studentName)} · ${escapeHtml(d.classTitle)}
         </td>
       </tr>
       <tr>
         <td style="padding:8px 0;color:#525252;">Date</td>
         <td style="padding:8px 0;text-align:right;">${escapeHtml(formatDate(d.sessionDate))}</td>
       </tr>
       <tr>
         <td style="padding:8px 0;color:#525252;">Credit note</td>
         <td style="padding:8px 0;text-align:right;">${escapeHtml(d.referenceNumber)}</td>
       </tr>
       <tr>
         <td style="padding:8px 0;border-top:1px solid #f0f0f0;color:#525252;">This credit note</td>
         <td style="padding:8px 0;border-top:1px solid #f0f0f0;text-align:right;font-weight:600;font-variant-numeric:tabular-nums;">
           ${money(d.amount)}
         </td>
       </tr>
       <tr>
         <td style="padding:8px 0;color:#525252;">
           Total credit with ${escapeHtml(d.businessName)}
         </td>
         <td style="padding:8px 0;text-align:right;font-weight:600;font-variant-numeric:tabular-nums;">
           ${money(d.creditBalance)}
         </td>
       </tr>
     </table>
     ${reasonLine}
     <p style="margin:0 0 8px;font-size:14px;line-height:1.5;color:#525252;">
       Your total includes this credit and any earlier ones still unused. It is
       applied automatically to your next invoice from
       ${escapeHtml(d.businessName)} — there is nothing you need to do, and no
       payment is needed for the credited lesson.
     </p>
     <p style="margin:0;font-size:13px;line-height:1.5;color:#6b6b6b;">
       If this doesn't look right, reply to your coach — they can correct the
       attendance again.
     </p>`,
  );
}

export async function sendCreditNoteEmail(opts: {
  apiKey: string | undefined;
  to: string | undefined;
  subject: string;
  html: string;
  fromName: string;
  idempotencyKey?: string;
}): Promise<SendResult> {
  if (!opts.apiKey) {
    return { sent: false, outcome: "no_api_key", reason: "RESEND_API_KEY not set" };
  }
  if (!opts.to) {
    return { sent: false, outcome: "no_recipient", reason: "no recipient" };
  }

  try {
    const res = await postResendEmail({
      method: "POST",
      headers: {
        Authorization: `Bearer ${opts.apiKey}`,
        "Content-Type": "application/json",
        ...(opts.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: `${opts.fromName} <noreply@swimchapter.com>`,
        to: [opts.to],
        subject: opts.subject,
        html: opts.html,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      const outcome = outcomeForStatus(res.status, body);
      return {
        sent: outcome === "key_reused",
        outcome,
        reason: `resend ${res.status}: ${body}`,
      };
    }
    return { sent: true, outcome: "ok" };
  } catch (e) {
    return { sent: false, outcome: "threw", reason: (e as Error).message };
  }
}
