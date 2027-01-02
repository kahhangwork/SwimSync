
const DEFAULT_FROM = "SwimChapter <noreply@swimchapter.com>";

export type SendResult = { sent: boolean; reason?: string };

export type InviteEmailData = {
  adminName: string;
  businessName: string;
  actionLink: string;
  joinCode?: string;
};

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildInviteEmailSubject(data: InviteEmailData): string {
  const biz = data.businessName?.trim();
  return biz
    ? `Set up ${biz} on SwimChapter`
    : "Set up your business on SwimChapter";
}

export function buildInviteEmailHtml(data: InviteEmailData): string {
  const name = escapeHtml(data.adminName?.trim() || "there");
  const biz = escapeHtml(data.businessName?.trim() || "your business");
  const link = escapeHtml(data.actionLink);
  const code = data.joinCode?.trim();

  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#fafafa;font-family:Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fafafa;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:8px;border:1px solid #e5e5e5;">
            <tr>
              <td style="padding:24px;text-align:center;border-bottom:1px solid #f0f0f0;">
                <span style="color:#0a0a0a;font-size:20px;font-weight:600;letter-spacing:-0.03em;">SwimChapter</span>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 24px;">
                <h1 style="margin:0 0 12px;font-size:24px;font-weight:600;line-height:1.2;letter-spacing:-0.02em;color:#0a0a0a;">You're set up on SwimChapter</h1>
                <p style="margin:0 0 16px;font-size:14px;color:#525252;line-height:1.5;">
                  Hi ${name}, an account has been created for you to run
                  <strong>${biz}</strong> on SwimChapter. Choose a password to get started.
                </p>
                <p style="margin:0 0 24px;font-size:14px;color:#525252;line-height:1.5;">
                  From there you can add your classes and coaches, assign children,
                  mark attendance and generate invoices.
                </p>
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
                ${
                  code
                    ? `<p style="margin:0 0 8px;font-size:13px;color:#525252;line-height:1.5;">
                  Your join code is
                  <strong style="font-size:16px;letter-spacing:0.04em;color:#0a0a0a;">${escapeHtml(
                    code
                  )}</strong> — parents enter this in the SwimChapter app to join ${biz}.
                  You can find and change it any time on your dashboard.
                </p>`
                    : ""
                }
                <p style="margin:16px 0 0;font-size:12px;color:#6b6b6b;line-height:1.5;">
                  This link can only be used once and expires 24 hours after it
                  was sent. If it has expired, ask your SwimChapter contact to send
                  you a new invite.
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 24px;text-align:center;border-top:1px solid #f0f0f0;">
                <p style="margin:0;font-size:12px;color:#6b6b6b;">Sent by SwimChapter</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export async function sendInviteEmail(
  opts: InviteEmailData & {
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
        to: opts.to,
        subject: buildInviteEmailSubject(opts),
        html: buildInviteEmailHtml(opts),
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return {
        sent: false,
        reason: `resend_${res.status}: ${body.slice(0, 200)}`,
      };
    }
    return { sent: true };
  } catch (e) {
    return { sent: false, reason: `fetch_error: ${(e as Error).message}` };
  }
}
