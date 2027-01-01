
const DEFAULT_FROM = "SwimChapter <noreply@swimchapter.com>";

export type SendResult = { sent: boolean; reason?: string };

export type ParentInviteEmailData = {
  businessName: string;
  studentName: string;
  actionLink: string;
  lessonsRecorded?: number;
};

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildParentInviteSubject(data: ParentInviteEmailData): string {
  const biz = data.businessName?.trim();
  return biz
    ? `${biz} has set up your SwimChapter account`
    : "Your SwimChapter account is ready";
}

export function buildParentInviteHtml(data: ParentInviteEmailData): string {
  const biz = escapeHtml(data.businessName?.trim() || "Your coach");
  const child = escapeHtml(data.studentName?.trim() || "your child");
  const link = escapeHtml(data.actionLink);
  const lessons = Number(data.lessonsRecorded ?? 0);

  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#fafafa;font-family:Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fafafa;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:8px;border:1px solid #e5e5e5;">
            <tr>
              <td style="padding:24px;text-align:center;border-bottom:1px solid #f0f0f0;">
                <span style="color:#0a0a0a;font-size:16px;font-weight:600;">${biz}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 24px;">
                <h1 style="margin:0 0 12px;font-size:24px;font-weight:600;line-height:1.2;letter-spacing:-0.02em;color:#0a0a0a;">Your account is ready</h1>
                <p style="margin:0 0 16px;font-size:14px;color:#525252;line-height:1.5;">
                  ${biz} uses SwimChapter for attendance and billing, and has already
                  added <strong>${child}</strong> for you. Choose a password to see
                  their attendance, invoices and payment details.
                </p>
                ${
                  lessons > 0
                    ? `<p style="margin:0 0 16px;font-size:14px;color:#525252;line-height:1.5;">
                  <strong>${lessons}</strong> lesson${lessons === 1 ? "" : "s"} ${
                        lessons === 1 ? "has" : "have"
                      } already been recorded for ${child}. These will appear on your
                  first invoice.
                </p>`
                    : ""
                }
                <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
                  <tr>
                    <td style="border-radius:6px;background:#2563eb;">
                      <a href="${link}"
                         style="display:inline-block;padding:12px 16px;font-size:14px;font-weight:600;line-height:20px;color:#ffffff;text-decoration:none;border-radius:6px;">
                        Set your password
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:16px 0 0;font-size:12px;color:#6b6b6b;line-height:1.5;">
                  This link can only be used once. If it has expired, ask ${biz}
                  to send you a new one.
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 24px;text-align:center;border-top:1px solid #f0f0f0;">
                <p style="margin:0;font-size:12px;color:#6b6b6b;">Sent via SwimChapter</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export async function sendParentInviteEmail(
  opts: ParentInviteEmailData & {
    apiKey: string | undefined;
    to: string | null | undefined;
    from?: string;
  }
): Promise<SendResult> {
  if (!opts.apiKey) return { sent: false, reason: "no_api_key" };
  if (!opts.to) return { sent: false, reason: "no_recipient" };

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "User-Agent": "SwimChapter",
        Authorization: `Bearer ${opts.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: opts.from ?? DEFAULT_FROM,
        to: [opts.to],
        subject: buildParentInviteSubject(opts),
        html: buildParentInviteHtml(opts),
      }),
    });
    if (!res.ok) {
      return { sent: false, reason: `resend_${res.status}` };
    }
    return { sent: true };
  } catch (e) {
    return { sent: false, reason: (e as Error).message };
  }
}
