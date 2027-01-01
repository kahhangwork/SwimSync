
const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sept", "Oct", "Nov", "Dec",
];

export const DEFAULT_FROM = "SwimChapter <noreply@swimchapter.com>";
export const DEFAULT_APP_URL = "https://app.swimchapter.com";

export type InvoiceEmailItem = {
  studentName: string;
  sessionDate: string;
  classTitle: string;
  amount: number;
  missed?: boolean;
};

export type InvoiceEmailData = {
  parentName: string;
  businessName?: string;
  logoUrl?: string | null;
  billingMonth: string;
  gross: number;
  packageApplied?: number;
  referralDiscount?: number;
  credit: number;
  balanceAdjustment?: number;
  net: number;
  dueDate: string;
  items: InvoiceEmailItem[];
  appUrl?: string;
};

export type SendOutcome =
  | "ok"
  | "no_api_key"
  | "no_recipient"
  | "rejected"
  | "key_reused"
  | "key_in_flight"
  | "server_error"
  | "threw";

export type SendResult = { sent: boolean; outcome: SendOutcome; reason?: string };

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

export function invoiceIdempotencyKey(invoiceId: string): string {
  return `invoice/${invoiceId}`;
}

export function formatBillingMonth(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) return ym;
  const month = MONTHS_LONG[Number(m[2]) - 1];
  return month ? `${month} ${m[1]}` : ym;
}

export function formatSessionDate(dateStr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return dateStr;
  const month = MONTHS_SHORT[Number(m[2]) - 1];
  if (!month) return dateStr;
  return `${Number(m[3])} ${month} ${m[1]}`;
}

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

export function buildInvoiceEmailSubject(data: InvoiceEmailData): string {
  const from = data.businessName?.trim();
  return from
    ? `Your ${from} invoice for ${formatBillingMonth(data.billingMonth)}`
    : `Your SwimChapter invoice for ${formatBillingMonth(data.billingMonth)}`;
}

const FONT = "Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const LABEL_TD = "padding:6px 0;font-size:13px;color:#525252;text-align:right;";
const MONEY_TD = "padding:6px 0;font-size:13px;color:#0a0a0a;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;";

export function buildInvoiceEmailHtml(data: InvoiceEmailData): string {
  const appUrl = data.appUrl ?? DEFAULT_APP_URL;
  const monthLabel = formatBillingMonth(data.billingMonth);
  const fullyCovered = data.net === 0;

  const rows = [...data.items]
    .sort((a, b) => a.sessionDate.localeCompare(b.sessionDate))
    .map(
      (i) => `
              <tr>
                <td style="padding:8px 0;font-size:13px;color:#525252;border-bottom:1px solid #f0f0f0;white-space:nowrap;">${escapeHtml(
                  formatSessionDate(i.sessionDate)
                )}</td>
                <td style="padding:8px 12px;font-size:13px;color:#0a0a0a;border-bottom:1px solid #f0f0f0;">${escapeHtml(
                  i.classTitle
                )}<span style="color:#6b6b6b;"> · ${escapeHtml(
        i.studentName
      )}${i.missed ? " · Missed without notice" : ""}</span></td>
                <td style="padding:8px 0;font-size:13px;color:#0a0a0a;border-bottom:1px solid #f0f0f0;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;">${escapeHtml(
                  money(i.amount)
                )}</td>
              </tr>`
    )
    .join("");

  const packageRow =
    (data.packageApplied ?? 0) > 0
      ? `
              <tr>
                <td colspan="2" style="${LABEL_TD}">Package applied</td>
                <td style="${MONEY_TD}">−${escapeHtml(
                  money(data.packageApplied ?? 0)
                )}</td>
              </tr>`
      : "";

  const referralRow =
    (data.referralDiscount ?? 0) > 0
      ? `
              <tr>
                <td colspan="2" style="${LABEL_TD}">Referral discount</td>
                <td style="${MONEY_TD}">−${escapeHtml(
                  money(data.referralDiscount ?? 0)
                )}</td>
              </tr>`
      : "";

  const creditRow =
    data.credit > 0
      ? `
              <tr>
                <td colspan="2" style="${LABEL_TD}">Credit applied</td>
                <td style="${MONEY_TD}">−${escapeHtml(
                  money(data.credit)
                )}</td>
              </tr>`
      : "";

  const adjustmentRow =
    (data.balanceAdjustment ?? 0) > 0
      ? `
              <tr>
                <td colspan="2" style="${LABEL_TD}">Adjustment from a prior invoice</td>
                <td style="${MONEY_TD}">+${escapeHtml(
                  money(data.balanceAdjustment ?? 0)
                )}</td>
              </tr>`
      : "";

  const covers = [
    (data.packageApplied ?? 0) > 0 ? "lesson package" : "",
    (data.referralDiscount ?? 0) > 0 ? "referral discount" : "",
    data.credit > 0 ? "credit balance" : "",
  ].filter(Boolean);
  const coveredBy = `your ${covers.join(", ").replace(/, ([^,]*)$/, " and $1") || "credit balance"}`;
  const payBlock = fullyCovered
    ? `<p style="margin:0 0 8px;font-size:14px;line-height:1.5;color:#525252;">
              This invoice is <strong style="color:#0a0a0a;">fully covered by ${coveredBy}</strong> — there's nothing to pay. You can view the details in the app.
            </p>`
    : `<p style="margin:0 0 20px;font-size:14px;line-height:1.5;color:#525252;">
              Please pay by <strong style="color:#0a0a0a;">${escapeHtml(
                formatSessionDate(data.dueDate)
              )}</strong>. Pay via the coach's PayNow QR code shown in the app, then the coach will mark it as paid.
            </p>`;

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fafafa;padding:32px 0;font-family:${FONT};">
  <tr>
    <td align="center">
      <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #e5e5e5;border-radius:8px;">
        <tr>
          <td style="padding:24px 32px;border-bottom:1px solid #f0f0f0;">
            ${
              data.logoUrl
                ? `<img src="${escapeHtml(data.logoUrl)}" alt="${escapeHtml(
                    data.businessName ?? "Logo"
                  )}" height="28" style="height:28px;vertical-align:middle;border:0;" />`
                : `<span style="color:#0a0a0a;font-size:16px;font-weight:600;">${escapeHtml(
                    data.businessName ?? "SwimChapter"
                  )}</span>`
            }
          </td>
        </tr>
        <tr>
          <td style="padding:32px;">
            <h1 style="margin:0 0 12px;font-size:24px;font-weight:600;line-height:1.2;letter-spacing:-0.02em;color:#0a0a0a;">Your invoice for ${escapeHtml(
              monthLabel
            )} is ready</h1>
            <p style="margin:0 0 20px;font-size:14px;line-height:1.5;color:#525252;">
              Hi ${escapeHtml(
                data.parentName
              )}, here's your ${escapeHtml(
                data.businessName ?? "SwimChapter"
              )} invoice for <strong style="color:#0a0a0a;">${escapeHtml(
    monthLabel
  )}</strong>.
            </p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 4px;">
              ${rows}
            </table>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
              <tr>
                <td colspan="2" style="padding:10px 0 6px;font-size:13px;color:#525252;text-align:right;">Subtotal</td>
                <td style="padding:10px 0 6px;font-size:13px;color:#0a0a0a;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;">${escapeHtml(
                  money(data.gross)
                )}</td>
              </tr>${packageRow}${referralRow}${creditRow}${adjustmentRow}
              <tr>
                <td colspan="2" style="padding:8px 0;font-size:16px;font-weight:600;color:#0a0a0a;text-align:right;border-top:1px solid #e5e5e5;">Amount due</td>
                <td style="padding:8px 0;font-size:16px;font-weight:600;color:#0a0a0a;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;border-top:1px solid #e5e5e5;">${escapeHtml(
    money(data.net)
  )}</td>
              </tr>
            </table>
            ${payBlock}
            <table role="presentation" cellpadding="0" cellspacing="0" style="margin:12px 0 8px;">
              <tr>
                <td style="border-radius:6px;background:#2563eb;">
                  <a href="${escapeHtml(appUrl)}"
                     style="display:inline-block;padding:12px 16px;font-size:14px;font-weight:600;line-height:20px;color:#ffffff;text-decoration:none;border-radius:6px;">
                    View invoice in the app
                  </a>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 32px;border-top:1px solid #f0f0f0;">
            <!-- SwimChapter stays in the FOOTER only: the platform is the sender
                 of record, but the bill is the business's. -->
            <p style="margin:0;font-size:12px;color:#6b6b6b;">${escapeHtml(
              data.businessName ?? "SwimChapter"
            )} · sent via SwimChapter</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>`;
}



export type BlockingLessonSummary = {
  class_title: string;
  session_date: string;
  unmarked_student_count: number;
};

export function buildBlockedEmailHtml(
  billingMonth: string,
  blocking: BlockingLessonSummary[]
): string {
  const rows = blocking
    .map(
      (b) =>
        `<li style="margin:0 0 6px"><strong>${escapeHtml(b.class_title)}</strong> — ${escapeHtml(
          formatSessionDate(b.session_date)
        )} <span style="color:#b91c1c">(${b.unmarked_student_count} student${
          b.unmarked_student_count === 1 ? "" : "s"
        })</span></li>`
    )
    .join("");

  return `<!doctype html><html><body style="margin:0;font-family:${FONT};background:#fafafa;padding:24px">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e5e5e5;border-radius:8px;padding:24px">
    <h2 style="margin:0 0 12px;font-size:20px;font-weight:600;line-height:1.3;color:#0a0a0a">Invoices for ${escapeHtml(
      formatBillingMonth(billingMonth)
    )} could not be generated</h2>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#525252">
      Some lessons still have no attendance marked. Nothing has been billed.
      Mark these in the app — or mark them <strong style="color:#0a0a0a">cancelled</strong> if the
      lesson did not run — and invoicing will continue automatically.
    </p>
    <ul style="margin:0 0 16px;padding-left:18px;font-size:14px;line-height:1.5;color:#0a0a0a">${rows}</ul>
    <p style="margin:0;font-size:12px;color:#6b6b6b">
      You will not get this reminder again until the outstanding lessons change.
    </p>
  </div></body></html>`;
}

export type BlockedNoticeCandidate = {
  id: string;
  email: string | null;
  role: string;
  tenant_id: string | null;
  admin_role_id: string | null;
};

export function blockedNoticeRecipients(
  candidates: BlockedNoticeCandidate[],
  ownerIds: Set<string>,
  opsEditRoleIds: Set<string>,
): BlockedNoticeCandidate[] {
  return candidates.filter((c) => {
    if (!c.email) return false;
    if (c.role === "coach" || c.role === "platform_admin") return true;
    if (c.role !== "tenant_admin") return false;
    return ownerIds.has(c.id) ||
      (c.admin_role_id !== null && opsEditRoleIds.has(c.admin_role_id));
  });
}
