
import { dateInTimeZone } from "../../generate-invoices/dates.ts";
import { postResendEmail } from "../dao/resend.ts";

export type PackageEmailData = {
  parentName: string;
  businessName: string;
  logoUrl?: string | null;
  packageName: string;
  lessonCount: number;
  ratePerLesson: number;
  totalValue: number;
  amountPayable?: number;
  discountAmount?: number;
  expiresOn?: string | null;
  noExpiry?: boolean;
  startDate?: string | null;
  payUrl?: string | null;
  childName?: string | null;
};

function forChild(d: PackageEmailData): string {
  return d.childName ? ` for ${d.childName}` : "";
}

function forChildHtml(d: PackageEmailData): string {
  return d.childName ? ` for <strong>${escapeHtml(d.childName)}</strong>` : "";
}

export function payable(d: PackageEmailData): number {
  return d.amountPayable ?? d.totalValue;
}

function discountLine(d: PackageEmailData): string {
  if (!d.discountAmount || d.discountAmount <= 0) return "";
  return `<p style="margin:0 0 16px;font-size:13px;color:#525252;">
       Referral discount applied: ${escapeHtml(money(d.discountAmount))} off ${escapeHtml(money(d.totalValue))}.
     </p>`;
}

export type SendResult = { sent: boolean; reason?: string };

export type ReferralRewardEmailData = {
  businessName: string;
  logoUrl?: string | null;
  discountType: "percent" | "amount" | null;
  discountValue: number | null;
  invoiceDiscountType?: "percent" | "amount" | null;
  invoiceDiscountValue?: number | null;
  expiresOn?: string | null;
};

export type EmailType = "requested" | "confirmed" | "offered" | "referral_reward";

export function authorizePackageEmail(
  type: EmailType,
  pkg: {
    status: string;
    offeredBy: string | null;
    parentProfileId: string | null;
    tenantId: string;
  },
  caller: {
    id: string;
    isAdminOfTenant: boolean;
    profileTenantId: string | null;
  },
): boolean {
  switch (type) {
    case "requested":
      return caller.id === pkg.parentProfileId && pkg.status === "pending";
    case "offered":
      return caller.isAdminOfTenant && !!pkg.offeredBy && pkg.status === "pending";
    case "confirmed":
      return caller.profileTenantId === pkg.tenantId && pkg.status === "active";
    case "referral_reward":
      return caller.isAdminOfTenant;
  }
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

export function sgDateOfStamp(ts: string): string | null {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return null;
  return dateInTimeZone(d, "Asia/Singapore");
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

export function buildRequestedSubject(d: PackageEmailData): string {
  return `Your ${d.businessName} package request${forChild(d)} — pay ${money(payable(d))} by PayNow`;
}

export function buildRequestedHtml(d: PackageEmailData): string {
  return shell(
    d.businessName,
    d.logoUrl,
    `<h1 style="margin:0 0 12px;font-size:24px;font-weight:600;line-height:1.2;letter-spacing:-0.02em;color:#0a0a0a;">Almost there — pay by PayNow</h1>
     <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#525252;">
       Hi ${escapeHtml(d.parentName)}, you've requested
       <strong>${escapeHtml(d.packageName)}</strong>${forChildHtml(d)} from
       ${escapeHtml(d.businessName)} — ${d.lessonCount} lessons at
       ${escapeHtml(money(d.ratePerLesson))} each.
     </p>
     <p style="margin:0 0 16px;font-size:24px;font-weight:600;color:#0a0a0a;font-variant-numeric:tabular-nums;">${escapeHtml(money(payable(d)))}</p>
     ${discountLine(d)}
     <p style="margin:0 0 8px;font-size:14px;line-height:1.5;color:#525252;">
       Transfer the amount using the PayNow QR code shown in the SwimChapter app
       (Billing &rarr; Packages). Your package activates once
       ${escapeHtml(d.businessName)} confirms the money has arrived — you'll
       get another email then.
     </p>`
  );
}

export function buildConfirmedSubject(d: PackageEmailData): string {
  return `Your ${d.businessName} package${forChild(d)} is active — ${d.lessonCount} lessons`;
}

export function buildConfirmedHtml(d: PackageEmailData): string {
  return shell(
    d.businessName,
    d.logoUrl,
    `<h1 style="margin:0 0 12px;font-size:24px;font-weight:600;line-height:1.2;letter-spacing:-0.02em;color:#0a0a0a;">Your package is active</h1>
     <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#525252;">
       Hi ${escapeHtml(d.parentName)}, ${escapeHtml(d.businessName)} has
       confirmed your payment. <strong>${escapeHtml(d.packageName)}</strong>${forChildHtml(d)}
       is now active:
     </p>
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;">
       <tr>
         <td style="padding:6px 0;font-size:13px;color:#525252;">Lessons</td>
         <td style="padding:6px 0;font-size:13px;color:#0a0a0a;text-align:right;font-variant-numeric:tabular-nums;">${d.lessonCount} × ${escapeHtml(money(d.ratePerLesson))}</td>
       </tr>
       <tr>
         <td style="padding:6px 0;font-size:13px;color:#525252;">Value</td>
         <td style="padding:6px 0;font-size:13px;color:#0a0a0a;text-align:right;font-variant-numeric:tabular-nums;">${escapeHtml(money(d.totalValue))}</td>
       </tr>
       ${
         d.discountAmount && d.discountAmount > 0
           ? `<tr>
         <td style="padding:6px 0;font-size:13px;color:#525252;">Referral discount</td>
         <td style="padding:6px 0;font-size:13px;color:#0a0a0a;text-align:right;font-variant-numeric:tabular-nums;">−${escapeHtml(money(d.discountAmount))}</td>
       </tr>
       <tr>
         <td style="padding:6px 0;font-size:13px;color:#525252;font-weight:600;">You paid</td>
         <td style="padding:6px 0;font-size:13px;color:#0a0a0a;text-align:right;font-weight:600;font-variant-numeric:tabular-nums;">${escapeHtml(money(payable(d)))}</td>
       </tr>`
           : ""
       }
       ${
         d.noExpiry || d.expiresOn
           ? `<tr>
         <td style="padding:6px 0;font-size:13px;color:#525252;">Valid until</td>
         <td style="padding:6px 0;font-size:13px;color:#0a0a0a;text-align:right;">${d.noExpiry || !d.expiresOn ? "No end date" : escapeHtml(formatDate(d.expiresOn))}</td>
       </tr>`
           : ""
       }
     </table>
     <p style="margin:0;font-size:14px;line-height:1.5;color:#525252;">
       Lessons now come out of your package automatically. You can watch the
       balance any time in the app under Billing &rarr; Packages.
     </p>`
  );
}

export function buildOfferedSubject(d: PackageEmailData): string {
  return `Your next ${d.businessName} swim package${forChild(d)} is ready to pay`;
}

export function buildOfferedHtml(d: PackageEmailData): string {
  const payUrl = d.payUrl ?? DEFAULT_APP_URL;
  return shell(
    d.businessName,
    d.logoUrl,
    `<h1 style="margin:0 0 12px;font-size:24px;font-weight:600;line-height:1.2;letter-spacing:-0.02em;color:#0a0a0a;">Your next package is ready</h1>
     <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#525252;">
       Hi ${escapeHtml(d.parentName)}, ${escapeHtml(d.businessName)} has
       prepared your next package — <strong>${escapeHtml(d.packageName)}</strong>${forChildHtml(d)},
       ${d.lessonCount} lessons at ${escapeHtml(money(d.ratePerLesson))} each.
     </p>
     <p style="margin:0 0 16px;font-size:24px;font-weight:600;color:#0a0a0a;font-variant-numeric:tabular-nums;">${escapeHtml(money(payable(d)))}</p>
     ${discountLine(d)}
     ${
       d.startDate
         ? `<p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#525252;">
       Starts <strong>${escapeHtml(formatDate(d.startDate))}</strong>.
     </p>`
         : ""
     }
     <p style="margin:0 0 20px;">
       <a href="${escapeHtml(payUrl)}" style="display:inline-block;background:#2563eb;color:#ffffff;font-size:14px;font-weight:600;line-height:20px;text-decoration:none;padding:12px 16px;border-radius:6px;">Pay by PayNow</a>
     </p>
     <p style="margin:0;font-size:13px;line-height:1.5;color:#6b6b6b;">
       The page shows a PayNow QR with the amount and reference filled in. Your
       package activates once ${escapeHtml(d.businessName)} confirms the payment.
     </p>`
  );
}

export function discountPhrase(
  type: "percent" | "amount" | null,
  value: number | null,
): string {
  if (type === "percent" && value != null) return `${value}% off`;
  if (type === "amount" && value != null) return `${money(value)} off`;
  return "a discount off";
}

const onInvoices = (d: ReferralRewardEmailData) => !!d.invoiceDiscountType && !!d.invoiceDiscountValue;

export function buildReferralRewardSubject(d: ReferralRewardEmailData): string {
  if (onInvoices(d)) return `You've earned a discount at ${d.businessName}`;
  return `You've earned ${discountPhrase(d.discountType, d.discountValue)} your next ${d.businessName} package`;
}

export function buildReferralRewardHtml(d: ReferralRewardEmailData): string {
  const phrase = discountPhrase(d.discountType, d.discountValue);
  const both = onInvoices(d);
  const packagePart = d.discountType && d.discountValue ? `<strong>${escapeHtml(phrase)}</strong> your next package` : "";
  const invoicePart = both ? `<strong>${escapeHtml(discountPhrase(d.invoiceDiscountType!, d.invoiceDiscountValue!))}</strong> your next monthly invoice` : "";
  const earned = both ? [packagePart, invoicePart].filter(Boolean).join(" or ") : `<strong>${escapeHtml(phrase)}</strong> your next package`;
  return shell(
    d.businessName,
    d.logoUrl,
    `<h1 style="margin:0 0 12px;font-size:24px;font-weight:600;line-height:1.2;letter-spacing:-0.02em;color:#0a0a0a;">Thanks for the referral 🎉</h1>
     <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#525252;">
       Good news — a family you referred to ${escapeHtml(d.businessName)} has
       ${both ? "made their first payment" : "started their first package"}. As a thank-you, you've earned
       ${earned}.
     </p>
     ${
       d.expiresOn
         ? `<p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#525252;">
       Use it by <strong>${escapeHtml(formatDate(d.expiresOn))}</strong>.
     </p>`
         : ""
     }
     <p style="margin:0;font-size:14px;line-height:1.5;color:#525252;">
       ${
         both
           ? `The discount comes off by itself. ${
             packagePart
               ? "If you have package lessons left, it waits for your next package."
               : "If you have package lessons left, it waits until they are used or have ended."
           }`
           : `The discount is applied automatically to your next package —
       ${escapeHtml(d.businessName)} will sort it out when you renew.`
       }
     </p>`
  );
}

export async function sendPackageEmail(opts: {
  apiKey: string | undefined;
  to: string | undefined;
  subject: string;
  html: string;
  fromName: string;
}): Promise<SendResult> {
  if (!opts.apiKey) return { sent: false, reason: "RESEND_API_KEY not set" };
  if (!opts.to) return { sent: false, reason: "no recipient" };

  try {
    const res = await postResendEmail({
      method: "POST",
      headers: {
        Authorization: `Bearer ${opts.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `${opts.fromName} <noreply@swimchapter.com>`,
        to: [opts.to],
        subject: opts.subject,
        html: opts.html,
      }),
    });
    if (!res.ok) {
      return { sent: false, reason: `resend ${res.status}: ${await res.text()}` };
    }
    return { sent: true };
  } catch (e) {
    return { sent: false, reason: (e as Error).message };
  }
}
