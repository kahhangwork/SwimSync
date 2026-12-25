import { monthLabel } from "@/lib/billingMonths";
import type { Membership, Referral, Reward } from "../types";
import type { MembershipRow, ReferralSelectRow, RewardSelectRow } from "../dao/referrals.repo";

export function toMemberships(rows: MembershipRow[] | null): Membership[] {
  const members = (rows ?? []).map((m) => {
    const p = Array.isArray(m.parents) ? m.parents[0] : m.parents;
    const pr = Array.isArray(p?.profiles) ? p.profiles[0] : p?.profiles;
    return {
      membership_id: m.id,
      parent_id: m.parent_id,
      name: pr?.full_name ?? "—",
      code: m.referral_code ?? null,
      disabled_at: m.referral_code_disabled_at ?? null,
    };
  });
  const counts = new Map<string, number>();
  for (const member of members) counts.set(member.name, (counts.get(member.name) ?? 0) + 1);
  return members.map(member => counts.get(member.name) === 1 ? member : {
    ...member, name: `${member.name} · ${member.code ?? member.parent_id}`,
  });
}

export function stampOrder(iso: string): number {
  const fraction = iso.match(/\.(\d+)/)?.[1] ?? "";
  return Date.parse(iso) * 1000 + Number(fraction.padEnd(6, "0").slice(3, 6));
}

export function toReferrals(rows: ReferralSelectRow[] | null, nameById: Map<string, string>): Referral[] {
  return (rows ?? []).map((r) => ({
    id: r.id,
    referrerId: r.referrer_parent_id,
    refereeId: r.referee_parent_id,
    referrer: nameById.get(r.referrer_parent_id) ?? "—",
    referee: nameById.get(r.referee_parent_id) ?? "—",
    status: r.status,
    void_reason: r.void_reason ?? null,
    created_at: r.created_at,
    converted_at: r.converted_at ?? null,
  }));
}

export function toRewards(rows: RewardSelectRow[] | null, nameById: Map<string, string>): Reward[] {
  return (rows ?? []).map((r) => ({
    id: r.id,
    beneficiaryId: r.parent_id,
    beneficiary: nameById.get(r.parent_id) ?? "—",
    kind: r.kind,
    onInvoice: !r.used_invoice_id ? null : r.invoices ? `on the ${monthLabel(r.invoices.billing_month)} invoice` : "on a monthly invoice",
    status: r.status,
    earned_at: r.earned_at,
    expires_at: r.expires_at ?? null,
    void_reason: r.void_reason ?? null,
  }));
}

export function displayStatus(r: Reward): string {
  if (r.status === "available" && r.expires_at && new Date(r.expires_at) <= new Date()) {
    return "expired";
  }
  return r.status;
}

export function canVoidReferral(r: Pick<Referral, "status">): boolean {
  return r.status === "pending";
}
