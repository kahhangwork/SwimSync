
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../../_shared/database.overrides.ts";
import type { CreatedInvoice, CreatedInvoiceItem } from "../types.ts";
import * as repo from "../dao/email.repo.ts";
import type { InvoiceEmailRow } from "../dao/email.repo.ts";
import { claimInvoiceEmailRpc } from "../dao/email.rpc.ts";
import { postResendEmail } from "../dao/resend.ts";
import {
  DEFAULT_APP_URL,
  DEFAULT_FROM,
  blockedNoticeRecipients,
  buildBlockedEmailHtml,
  buildInvoiceEmailHtml,
  buildInvoiceEmailSubject,
  formatBillingMonth,
  invoiceIdempotencyKey,
  outcomeForStatus,
  settleActionFor,
} from "./emailTemplates.ts";
import type {
  BlockedNoticeCandidate,
  BlockingLessonSummary,
  InvoiceEmailData,
  SendOutcome,
  SendResult,
  SettleAction,
} from "./emailTemplates.ts";


export async function sendInvoiceEmail(
  opts: InvoiceEmailData & {
    apiKey: string | undefined;
    to: string | null | undefined;
    from?: string;
    idempotencyKey?: string;
  }
): Promise<SendResult> {
  if (!opts.apiKey) return { sent: false, outcome: "no_api_key", reason: "no_api_key" };
  if (!opts.to) return { sent: false, outcome: "no_recipient", reason: "no_recipient" };

  const subject = buildInvoiceEmailSubject(opts);
  const html = buildInvoiceEmailHtml(opts);

  try {
    const res = await postResendEmail({
      method: "POST",
      headers: {
        "Authorization": `Bearer ${opts.apiKey}`,
        "Content-Type": "application/json",
        ...(opts.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: opts.from ?? DEFAULT_FROM,
        to: opts.to,
        subject,
        html,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      const outcome = outcomeForStatus(res.status, body);
      return {
        sent: outcome === "key_reused",
        outcome,
        reason: `resend_${res.status}: ${body.slice(0, 200)}`,
      };
    }
    return { sent: true, outcome: "ok" };
  } catch (e) {
    return { sent: false, outcome: "threw", reason: `fetch_error: ${(e as Error).message}` };
  }
}


export type InvoiceEmailClaim = { claimedAt: string; priorState: string };

export async function claimInvoiceEmail(
  supabase: SupabaseClient<Database>,
  invoiceId: string,
  manual = false
): Promise<InvoiceEmailClaim | null> {
  const { data, error } = await claimInvoiceEmailRpc(supabase, invoiceId, manual);
  if (error) {
    console.log(`invoice email claim failed (${invoiceId}): ${error.message}`);
    return null;
  }
  const row = (data as { claimed_at: string; prior_state: string }[] | null)?.[0];
  return row ? { claimedAt: row.claimed_at, priorState: row.prior_state } : null;
}

export async function settleInvoiceEmail(
  supabase: SupabaseClient<Database>,
  invoiceId: string,
  claimedAt: string,
  action: SettleAction
): Promise<void> {
  if (action === "keep") return;
  const patch =
    action === "sent"
      ? { invoice_email_sent_at: new Date().toISOString(), invoice_email_claimed_at: null }
      : { invoice_email_claimed_at: null };
  try {
    const { error } = await repo.settleInvoiceEmailRow(supabase, patch, invoiceId, claimedAt);
    if (error) console.log(`invoice email settle (${action}) failed (${invoiceId}): ${error.message}`);
  } catch (e) {
    console.log(`invoice email settle (${action}) threw (${invoiceId}): ${(e as Error).message}`);
  }
}

export type InvoiceSendResult = {
  invoiceId: string;
  claimed: boolean;
  sent: boolean;
  outcome?: SendOutcome;
};

export type EmailSendOpts = {
  apiKey?: string;
  appUrl?: string;
  maxPerSecond?: number;
};

export const EMAIL_CONCURRENCY = 5;

export const RESEND_DEFAULT_MAX_PER_SECOND = 2;

let lastResendStart = 0;
let gateChain: Promise<void> = Promise.resolve();

export function resendGate(maxPerSecond?: number): Promise<void> {
  const rate = maxPerSecond && maxPerSecond > 0 ? maxPerSecond : RESEND_DEFAULT_MAX_PER_SECOND;
  const spacing = 1000 / rate;
  const turn = gateChain.then(async () => {
    const wait = lastResendStart + spacing - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastResendStart = Date.now();
  });
  gateChain = turn.catch(() => {});
  return turn;
}

async function emailInvoices(
  supabase: SupabaseClient<Database>,
  invoices: CreatedInvoice[],
  opts: EmailSendOpts & { manual?: boolean } = {}
): Promise<{ emailsSent: number; results: InvoiceSendResult[] }> {
  if (!invoices.length) return { emailsSent: 0, results: [] };
  const appUrl = opts.appUrl ?? DEFAULT_APP_URL;
  let emailsSent = 0;
  const results: InvoiceSendResult[] = new Array(invoices.length);

  try {
    const parentIds = [...new Set(invoices.map((c) => c.parent_id))];
    const studentIds = [
      ...new Set(invoices.flatMap((c) => c.items.map((i) => i.student_id))),
    ];

    const { data: parentRows } = await repo.readParentContacts(supabase, parentIds);
    const parentInfo: Record<string, { email: string | null; name: string }> = {};
    for (const row of parentRows ?? []) {
      const prof = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      parentInfo[row.id] = {
        email: prof?.email ?? null,
        name: prof?.full_name ?? "there",
      };
    }

    const tenantIds = [...new Set(invoices.map((c) => c.tenant_id).filter(Boolean))];
    const { data: tenantRows } = tenantIds.length
      ? await repo.readTenantBranding(supabase, tenantIds)
      : { data: [] as { id: string; display_name: string; logo_url: string | null }[] };
    const tenantInfo: Record<string, { name: string; logo: string | null }> = {};
    for (const row of tenantRows ?? []) {
      tenantInfo[row.id] = { name: row.display_name, logo: row.logo_url ?? null };
    }

    const { data: studentRows } = await repo.readStudentNames(supabase, studentIds);
    const studentName: Record<string, string> = {};
    for (const row of studentRows ?? []) {
      studentName[row.id] = row.full_name ?? "";
    }

    const sendOne = async (inv: CreatedInvoice, idx: number): Promise<void> => {
      try {
        const claim = await claimInvoiceEmail(supabase, inv.invoice_id, opts.manual ?? false);
        if (!claim) {
          results[idx] = { invoiceId: inv.invoice_id, claimed: false, sent: false };
          return;
        }

        const info = parentInfo[inv.parent_id];
        const brand = tenantInfo[inv.tenant_id];
        if (opts.apiKey && info?.email) await resendGate(opts.maxPerSecond);
        const r = await sendInvoiceEmail({
          apiKey: opts.apiKey,
          to: info?.email,
          idempotencyKey: invoiceIdempotencyKey(inv.invoice_id),
          parentName: info?.name ?? "there",
          businessName: brand?.name,
          logoUrl: brand?.logo ?? null,
          billingMonth: inv.billing_month,
          gross: inv.gross,
          packageApplied: inv.package,
          referralDiscount: inv.referral,
          credit: inv.credit,
          balanceAdjustment: inv.balance_adjustment,
          net: inv.net,
          dueDate: inv.due_date,
          appUrl,
          items: inv.items.map((i) => ({
            studentName: i.student_name ?? studentName[i.student_id] ?? "",
            sessionDate: i.session_date,
            classTitle: i.class_title,
            amount: i.amount,
            missed: i.missed,
          })),
        });
        const action = settleActionFor(r.outcome);
        await settleInvoiceEmail(supabase, inv.invoice_id, claim.claimedAt, action);

        results[idx] = { invoiceId: inv.invoice_id, claimed: true, sent: action === "sent", outcome: r.outcome };
        if (action === "sent") emailsSent++;
        else console.log(`invoice email not sent (${inv.invoice_id}): ${r.reason} [claim ${action}]`);
      } catch (e) {
        console.log(`invoice email threw (${inv.invoice_id}): ${(e as Error).message}`);
        results[idx] = { invoiceId: inv.invoice_id, claimed: false, sent: false };
      }
    };

    let next = 0;
    const worker = async () => {
      while (next < invoices.length) {
        const idx = next++;
        await sendOne(invoices[idx], idx);
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(EMAIL_CONCURRENCY, invoices.length) }, worker)
    );
  } catch (e) {
    console.log(`invoice email step error: ${(e as Error).message}`);
  }

  return { emailsSent, results };
}

export async function emailCreatedInvoices(
  supabase: SupabaseClient<Database>,
  created: CreatedInvoice[],
  opts: EmailSendOpts = {}
): Promise<{ emailsSent: number }> {
  if (!created.length) return { emailsSent: 0 };
  const { emailsSent } = await emailInvoices(supabase, created, opts);
  return { emailsSent };
}

export function invoiceEmailsEnabled(raw: string | undefined): boolean {
  return raw?.trim().toLowerCase() !== "off";
}

export function shouldRetryTenantEmails(
  status: string | undefined,
  isManual: boolean
): boolean {
  if (status === "tenant_suspended") return false;
  if (status === "tenant_unreadable") return false;
  if (status === "package_mode_unreadable" || status === "missed_lessons_unreadable") return false;
  if (status === "auto_disabled" && !isManual) return false;
  return true;
}


async function rebuildInvoices(
  supabase: SupabaseClient<Database>,
  rows: InvoiceEmailRow[]
): Promise<{ ok: true; invoices: CreatedInvoice[] } | { ok: false; reason: string }> {
  const { data: itemRows, error } = await repo.readInvoiceItemsFor(supabase, rows);
  if (error) return { ok: false, reason: error.message };
  const itemsByInvoice: Record<string, CreatedInvoiceItem[]> = {};
  for (const it of itemRows ?? []) {
    (itemsByInvoice[it.invoice_id] ??= []).push({
      student_id: it.student_id,
      student_name: it.student_name,
      session_date: it.session_date,
      class_title: it.class_title,
      amount: Number(it.amount),
      missed: it.attendance_status === "absent",
    });
  }
  const invoices: CreatedInvoice[] = [];
  for (const r of rows) {
    const items = itemsByInvoice[r.id] ?? [];
    if (!items.length) {
      console.log(`invoice email skipped (${r.id}): no items resolved`);
      continue;
    }
    invoices.push({
      invoice_id: r.id,
      parent_id: r.parent_id,
      tenant_id: r.tenant_id,
      billing_month: r.billing_month,
      gross: Number(r.gross_amount),
      package: Number(r.package_applied),
      referral: Number(r.referral_discount),
      credit: Number(r.credit_applied),
      balance_adjustment: Number(r.balance_adjustment ?? 0),
      net: Number(r.net_amount),
      due_date: r.due_date,
      items,
    });
  }
  return { ok: true, invoices };
}

export async function retryUnsentInvoiceEmails(
  supabase: SupabaseClient<Database>,
  tenantId: string,
  billingMonth: string,
  opts: EmailSendOpts & { excludeIds?: string[] } = {}
): Promise<{ emailsRetried: number }> {
  try {
    let discover = repo.discoverUnsentInvoices(supabase, tenantId, billingMonth);
    if (opts.excludeIds && opts.excludeIds.length) {
      discover = discover.not("id", "in", `(${opts.excludeIds.join(",")})`);
    }
    const { data: candidates, error: discoverErr } = await discover;
    if (discoverErr) {
      console.log(`invoice email retry discovery failed (${tenantId}/${billingMonth}): ${discoverErr.message}`);
      return { emailsRetried: 0 };
    }
    const rows = candidates ?? [];
    if (!rows.length) return { emailsRetried: 0 };

    const rebuilt = await rebuildInvoices(supabase, rows);
    if (!rebuilt.ok) {
      console.log(`invoice email retry items fetch failed (${tenantId}/${billingMonth}): ${rebuilt.reason}`);
      return { emailsRetried: 0 };
    }

    const { emailsSent } = await emailInvoices(supabase, rebuilt.invoices, opts);
    return { emailsRetried: emailsSent };
  } catch (e) {
    console.log(`invoice email retry error (${tenantId}/${billingMonth}): ${(e as Error).message}`);
    return { emailsRetried: 0 };
  }
}

export type ResendInvoiceResult = {
  sent: boolean;
  reason?:
    | "not found"
    | "tenant suspended"
    | "tenant check failed"
    | "lookup failed"
    | "nothing to send"
    | "sending"
    | "no items"
    | SendOutcome;
};

export async function resendInvoiceEmail(
  supabase: SupabaseClient<Database>,
  invoiceId: string,
  opts: EmailSendOpts = {}
): Promise<ResendInvoiceResult> {
  try {
    const { data: row, error } = await repo.readInvoiceForResend(supabase, invoiceId);
    if (error) {
      console.log(`invoice email resend lookup failed (${invoiceId}): ${error.message}`);
      return { sent: false, reason: "lookup failed" };
    }
    if (!row) return { sent: false, reason: "not found" };
    const state = row.invoice_email_state;
    if (state === "SENT") return { sent: false, reason: "nothing to send" };
    if (state === "SENDING") return { sent: false, reason: "sending" };

    const { data: tenant, error: tErr } = await repo.readTenantSuspendedAt(supabase, row);
    if (tErr || !tenant) return { sent: false, reason: "tenant check failed" };
    if ((tenant as { suspended_at: string | null }).suspended_at !== null) {
      return { sent: false, reason: "tenant suspended" };
    }

    const rebuilt = await rebuildInvoices(supabase, [row]);
    if (!rebuilt.ok) {
      console.log(`invoice email resend items fetch failed (${invoiceId}): ${rebuilt.reason}`);
      return { sent: false, reason: "lookup failed" };
    }
    if (!rebuilt.invoices.length) return { sent: false, reason: "no items" };

    const { results } = await emailInvoices(supabase, rebuilt.invoices, { ...opts, manual: true });
    const r = results[0];
    if (!r?.claimed) return { sent: false, reason: "sending" };
    return r.sent ? { sent: true } : { sent: false, reason: r.outcome };
  } catch (e) {
    console.log(`invoice email resend error (${invoiceId}): ${(e as Error).message}`);
    return { sent: false, reason: "lookup failed" };
  }
}

export async function notifyGenerationBlocked(
  supabase: SupabaseClient<Database>,
  billingMonth: string,
  blocking: BlockingLessonSummary[],
  opts: { apiKey?: string; tenantId?: string } = {}
): Promise<{ notified: number }> {
  if (!opts.apiKey || blocking.length === 0) return { notified: 0 };

  try {
    const fingerprint = blocking
      .map((b) => `${b.class_title}|${b.session_date}|${b.unmarked_student_count}`)
      .sort()
      .join(";");

    const { data: prior } = await repo.readBlockedNoticeState(supabase);

    const seen = (prior?.value ?? {}) as Record<string, string>;
    const seenKey = opts.tenantId ? `${opts.tenantId}:${billingMonth}` : billingMonth;
    if (seen[seenKey] === fingerprint) return { notified: 0 };

    const q = repo.profilesQuery(supabase);
    const { data: candidates } = opts.tenantId
      ? await q.or(`tenant_id.eq.${opts.tenantId},role.eq.platform_admin`)
      : await q.in("role", ["coach", "tenant_admin", "platform_admin"]);
    let ownersQ = repo.ownersQuery(supabase);
    if (opts.tenantId) ownersQ = ownersQ.eq("id", opts.tenantId);
    const [{ data: owners }, { data: opsEditRoles }] = await Promise.all([
      ownersQ,
      repo.readOpsEditRoles(supabase),
    ]);
    const recipients = blockedNoticeRecipients(
      (candidates ?? []) as BlockedNoticeCandidate[],
      new Set((owners ?? []).map((t) => t.owner_profile_id as string).filter(Boolean)),
      new Set((opsEditRoles ?? []).map((r) => r.role_id as string)),
    );

    const html = buildBlockedEmailHtml(billingMonth, blocking);
    const subject = `Action needed: ${formatBillingMonth(
      billingMonth
    )} invoices are blocked by unmarked attendance`;

    let notified = 0;
    for (const r of recipients) {
      const res = await postResendEmail({
        method: "POST",
        headers: {
          "Authorization": `Bearer ${opts.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: DEFAULT_FROM,
          to: r.email,
          subject,
          html,
        }),
      });
      if (res.ok) notified++;
    }

    if (notified > 0) {
      await repo.recordBlockedNotice(supabase, seen, seenKey, fingerprint);
    }

    return { notified };
  } catch (e) {
    console.error("notifyGenerationBlocked failed (ignored):", e);
    return { notified: 0 };
  }
}
