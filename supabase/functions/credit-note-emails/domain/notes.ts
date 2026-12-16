
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../../_shared/database.overrides.ts";
import {
  buildCreditNoteHtml,
  buildCreditNoteSubject,
  type CreditNoteEmailData,
  isSendableNote,
  type SendResult,
  type SettleAction,
  settleActionFor,
} from "./email.ts";
import * as repo from "../dao/creditNotes.repo.ts";
import { claimNoteRpc } from "../dao/creditNotes.rpc.ts";

export { NOTE_SELECT } from "../dao/noteSelect.ts";

export type NoteRow = {
  id: string;
  reference_number: string;
  amount: number | string;
  reason: string | null;
  status: string;
  applied_to_invoice_id: string | null;
  tenant_id: string;
  parent_id: string;
  invoice_item_id: string;
  lesson_session_id: string;
  student_name: string | null;
  invoice_items: unknown;
  parents: unknown;
  tenants: unknown;
  credit_note_email_state: string | null;
};

export function one<T>(v: unknown): T | undefined {
  return (Array.isArray(v) ? v[0] : v) as T | undefined;
}

export type Candidates =
  | { ok: true; notes: NoteRow[]; sending?: boolean }
  | { ok: false; reason: string };

export async function findUnsentBySession(
  svc: SupabaseClient<Database>,
  lessonSessionId: string,
  tenantId: string,
): Promise<Candidates> {
  const { data, error } = await repo.readUnsentBySession(svc, lessonSessionId, tenantId);
  if (error) return { ok: false, reason: `discovery failed: ${error.message}` };
  return { ok: true, notes: data ?? [] };
}

export async function findUnsentById(
  svc: SupabaseClient<Database>,
  creditNoteId: string,
): Promise<Candidates> {
  const { data, error } = await repo.readUnsentById(svc, creditNoteId);
  if (error) return { ok: false, reason: `lookup failed: ${error.message}` };
  if (!data) return { ok: true, notes: [] };
  const note: NoteRow = data;
  if (note.credit_note_email_state === "SENDING") return { ok: true, notes: [], sending: true };
  return { ok: true, notes: [note] };
}

export async function findSpentNoteIds(
  svc: SupabaseClient<Database>,
  noteIds: string[],
): Promise<{ ok: true; spent: Set<string> } | { ok: false; reason: string }> {
  if (!noteIds.length) return { ok: true, spent: new Set() };
  const { data, error } = await repo.readLiveApplications(svc, noteIds);
  if (error) return { ok: false, reason: `applications check failed: ${error.message}` };
  const spent = new Set<string>();
  for (const r of (data ?? []) as { credit_note_id: string }[]) {
    spent.add(r.credit_note_id);
  }
  return { ok: true, spent };
}

export async function findEmailedInvoiceItemIds(
  svc: SupabaseClient<Database>,
  invoiceItemIds: string[],
): Promise<{ ok: true; items: Set<string> } | { ok: false; reason: string }> {
  if (!invoiceItemIds.length) return { ok: true, items: new Set() };
  const { data, error } = await repo.readEmailedSiblings(svc, invoiceItemIds);
  if (error) return { ok: false, reason: `sibling check failed: ${error.message}` };
  const items = new Set<string>();
  for (const r of (data ?? []) as { invoice_item_id: string }[]) {
    items.add(r.invoice_item_id);
  }
  return { ok: true, items };
}

export async function fetchTenantSuspended(
  svc: SupabaseClient<Database>,
  tenantId: string,
): Promise<boolean | null> {
  const { data, error } = await repo.readTenantSuspendedAt(svc, tenantId);
  if (error || !data) {
    console.log(
      `credit-note email tenant check failed (${tenantId}): ${error?.message ?? "no row"}`,
    );
    return null;
  }
  return (data as { suspended_at: string | null }).suspended_at !== null;
}

export async function fetchBalances(
  svc: SupabaseClient<Database>,
  tenantId: string,
  parentIds: string[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!parentIds.length) return out;
  const { data } = await repo.readCreditBalances(svc, tenantId, parentIds);
  for (const b of (data ?? []) as { parent_id: string; credit_balance: number | string }[]) {
    out.set(b.parent_id, Number(b.credit_balance));
  }
  return out;
}

export type NoteClaim = { claimedAt: string; priorState: string; issuedAt: string };

export async function claimNote(
  svc: SupabaseClient<Database>,
  noteId: string,
  manual = false,
): Promise<{ ok: true; claim: NoteClaim | null } | { ok: false; reason: string }> {
  const { data, error } = await claimNoteRpc(svc, noteId, manual);
  if (error) return { ok: false, reason: `claim failed: ${error.message}` };
  const row = (data as { claimed_at: string; prior_state: string; issued_at: string }[] | null)?.[0];
  return {
    ok: true,
    claim: row ? { claimedAt: row.claimed_at, priorState: row.prior_state, issuedAt: row.issued_at } : null,
  };
}

export async function settleNote(
  svc: SupabaseClient<Database>,
  noteId: string,
  claimedAt: string,
  action: SettleAction,
): Promise<void> {
  if (action === "keep") return;
  const patch = action === "sent"
    ? { email_sent_at: new Date().toISOString(), email_claimed_at: null }
    : { email_claimed_at: null };
  try {
    const { error } = await repo.settleNoteRow(svc, patch, noteId, claimedAt);
    if (error) console.log(`credit-note email settle (${action}) failed (${noteId}): ${error.message}`);
  } catch (e) {
    console.log(`credit-note email settle (${action}) threw (${noteId}): ${(e as Error).message}`);
  }
}

export function creditNoteIdempotencyKey(noteId: string, claim: NoteClaim): string {
  const epoch = Date.parse(claim.issuedAt);
  return `credit-note/${noteId}/${Number.isNaN(epoch) ? claim.issuedAt : epoch}`;
}

export type SkipReason = "already-applied" | "invoice-line-already-emailed" | "no-snapshot";

export function skipReasonFor(
  note: NoteRow,
  ctx: { spent: Set<string>; emailedItems: Set<string> },
): SkipReason | null {
  if (
    !isSendableNote({
      status: note.status,
      appliedToInvoiceId: note.applied_to_invoice_id,
      hasApplications: ctx.spent.has(note.id),
    })
  ) {
    return "already-applied";
  }
  if (ctx.emailedItems.has(note.invoice_item_id)) {
    return "invoice-line-already-emailed";
  }
  const item = one<{ class_title: string; session_date: string }>(note.invoice_items);
  if (!item?.session_date) {
    return "no-snapshot";
  }
  return null;
}

export function buildEmailData(
  note: NoteRow,
  balances: Map<string, number>,
): { data: CreditNoteEmailData; to: string | undefined } {
  const item = one<{ class_title: string; session_date: string }>(note.invoice_items);
  const parent = one<{ profiles: unknown }>(note.parents);
  const profile = one<{ full_name: string; email: string }>(parent?.profiles);
  const tenant = one<{ display_name: string; logo_url: string | null }>(note.tenants);
  const businessName = tenant?.display_name ?? "Your coach";
  return {
    to: profile?.email,
    data: {
      parentName: profile?.full_name ?? "there",
      businessName,
      logoUrl: tenant?.logo_url ?? null,
      referenceNumber: note.reference_number,
      amount: Number(note.amount),
      creditBalance: balances.get(note.parent_id) ?? Number(note.amount),
      studentName: note.student_name ?? "your child",
      classTitle: item?.class_title ?? "a lesson",
      sessionDate: item!.session_date,
      reason: note.reason,
    },
  };
}

export async function sendNotes(
  svc: SupabaseClient<Database>,
  notes: NoteRow[],
  ctx: { spent: Set<string>; emailedItems: Set<string> },
  deps: {
    send: (
      data: CreditNoteEmailData,
      to: string | undefined,
      idempotencyKey: string,
    ) => Promise<SendResult>;
    balances: Map<string, number>;
    manual?: boolean;
  },
): Promise<{ sent: number; firstSkip: SkipReason | null }> {
  let sent = 0;
  let firstSkip: SkipReason | null = null;

  for (const note of notes) {
    try {
      const skip = skipReasonFor(note, ctx);
      if (skip) {
        if (!firstSkip) firstSkip = skip;
        console.log(`credit-note email skipped (${note.id}): ${skip}`);
        continue;
      }

      const { data, to } = buildEmailData(note, deps.balances);

      const claimed = await claimNote(svc, note.id, deps.manual ?? false);
      if (!claimed.ok) {
        console.log(`credit-note email ${claimed.reason} (${note.id})`);
        continue;
      }
      const claim = claimed.claim;
      if (!claim) continue;

      ctx.emailedItems.add(note.invoice_item_id);

      let result: SendResult;
      try {
        result = await deps.send(data, to, creditNoteIdempotencyKey(note.id, claim));
      } catch (e) {
        result = { sent: false, outcome: "threw", reason: (e as Error).message };
      }
      const action = settleActionFor(result.outcome);
      await settleNote(svc, note.id, claim.claimedAt, action);
      if (action === "sent") {
        sent++;
      } else {
        console.log(
          `credit-note email not sent (${note.id}): ${result.outcome} — ${result.reason} [claim ${action}]`,
        );
      }
    } catch (e) {
      console.log(`credit-note email threw (${note.id}): ${(e as Error).message}`);
    }
  }

  return { sent, firstSkip };
}

export function resendSender(apiKey: string | undefined) {
  return async (
    data: CreditNoteEmailData,
    to: string | undefined,
    idempotencyKey: string,
  ): Promise<SendResult> => {
    const { sendCreditNoteEmail } = await import("./email.ts");
    return await sendCreditNoteEmail({
      apiKey,
      to,
      subject: buildCreditNoteSubject(data),
      html: buildCreditNoteHtml(data),
      fromName: data.businessName,
      idempotencyKey,
    });
  };
}
