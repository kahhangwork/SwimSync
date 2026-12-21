import { readTableRows } from "@/lib/readTableRows";
import { supabase } from "@/lib/supabase";
import type { Settings } from "../types";
import type { DataOf } from "@/lib/database.overrides";

type MembershipSelected = DataOf<typeof loadMemberships>[number];
type ParentSelected = NonNullable<MembershipSelected["parents"]>;
type ProfileSelected = NonNullable<ParentSelected["profiles"]>;
type ParentEmbed = Omit<ParentSelected, "profiles"> & {
  profiles: ProfileSelected | ProfileSelected[] | null;
};
export type MembershipRow = Omit<MembershipSelected, "parents"> & {
  parents: ParentEmbed | ParentEmbed[] | null;
};
export type ReferralSelectRow = DataOf<typeof loadReferrals>[number];
export type RewardSelectRow = DataOf<typeof loadRewards>[number];

export async function myTenantId(): Promise<string | null> {
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return null;
  const { data } = await supabase
    .from("profiles").select("tenant_id").eq("id", user.user.id).single();
  return (data?.tenant_id as string | null) ?? null;
}

export function loadSettings(t: string) {
  return supabase.from("tenants")
    .select("referral_enabled, referral_discount_type, referral_discount_value, referral_reward_expiry_days")
    .eq("id", t).single();
}

function incomplete(): never {
  throw new Error("Incomplete referral details. Please try again.");
}

function checkedId(value: unknown) {
  if (typeof value !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)) incomplete();
  return value;
}

function timestamp(value: unknown) {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match || !Number.isFinite(Date.parse(value))) return false;
  const [, year, month, day] = match.map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return year > 0 && day > 0 && day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

function embed(value: unknown) {
  if (!Array.isArray(value)) return value;
  if (value.length > 1) incomplete();
  return value.length === 0 ? null : value[0];
}

function checkName(value: unknown) {
  const parent = embed(value);
  if (parent === null) return;
  if (!parent || typeof parent !== "object" || !("profiles" in parent)) incomplete();
  const profile = embed(parent.profiles);
  if (profile === null) return;
  if (!profile || typeof profile !== "object" || !("full_name" in profile) ||
    typeof profile.full_name !== "string") incomplete();
}

async function readList<T>(load: () => Promise<T[]>) {
  try {
    return { data: await load(), error: null };
  } catch (cause) {
    return { data: null, error: { message: (cause instanceof Error && cause.message.trim()) || "Could not load referrals." } };
  }
}

export function loadMemberships(t: string) {
  return readList(() => readTableRows((from, to) => supabase.from("parent_tenants")
    .select("id, parent_id, referral_code, referral_code_disabled_at, parents(profiles(full_name))", { count: "exact" })
    .eq("tenant_id", t).order("id").range(from, to), row => {
    checkedId(row.parent_id);
    checkName(row.parents);
    if ((row.referral_code !== null && typeof row.referral_code !== "string") ||
      (row.referral_code_disabled_at !== null && !timestamp(row.referral_code_disabled_at))) incomplete();
    return checkedId(row.id);
  }));
}

export function loadReferrals(t: string) {
  return readList(() => readTableRows((from, to) => supabase.from("referrals")
    .select("id, referrer_parent_id, referee_parent_id, status, void_reason, created_at, converted_at", { count: "exact" })
    .eq("tenant_id", t).order("created_at", { ascending: false }).order("id").range(from, to), row => {
    checkedId(row.referrer_parent_id);
    checkedId(row.referee_parent_id);
    if (!["pending", "converted", "void"].includes(row.status) ||
      (row.void_reason !== null && typeof row.void_reason !== "string") ||
      !timestamp(row.created_at) || (row.converted_at !== null && !timestamp(row.converted_at))) incomplete();
    return checkedId(row.id);
  }));
}

export function loadRewards(t: string) {
  return readList(() => readTableRows((from, to) => supabase.from("referral_rewards")
    .select("id, parent_id, kind, status, earned_at, expires_at, void_reason", { count: "exact" })
    .eq("tenant_id", t).order("earned_at", { ascending: false }).order("id").range(from, to), row => {
    checkedId(row.parent_id);
    if (!["referee_first", "referrer", "manual"].includes(row.kind) ||
      !["available", "reserved", "used", "expired", "void"].includes(row.status) ||
      (row.void_reason !== null && typeof row.void_reason !== "string") ||
      !timestamp(row.earned_at) || (row.expires_at !== null && !timestamp(row.expires_at))) incomplete();
    return checkedId(row.id);
  }));
}

export function saveSettings(tenant: string, settings: Settings) {
  return supabase.from("tenants").update({
    referral_enabled: settings.referral_enabled,
    referral_discount_type: settings.referral_discount_type,
    referral_discount_value: settings.referral_discount_value,
    referral_reward_expiry_days: settings.referral_reward_expiry_days,
  }).eq("id", tenant);
}
