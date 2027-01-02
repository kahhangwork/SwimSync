import { supabase } from "@/lib/supabase";
import type { Assert, Extends, Rpc } from "@/lib/database.overrides";

export type SetReferralCodeDisabledArgs = {
  p_parent_tenant_id: string;
  p_disabled: boolean;
};
type _CheckSetCodeDisabled = Assert<Extends<SetReferralCodeDisabledArgs, Rpc<"set_referral_code_disabled">["Args"]>>;
export function setReferralCodeDisabled(args: SetReferralCodeDisabledArgs) {
  return supabase.rpc("set_referral_code_disabled", args);
}

export type GrantReferralRewardArgs = { p_parent_id: string; p_reason: string };
type _CheckGrantReward = Assert<Extends<GrantReferralRewardArgs, Rpc<"grant_referral_reward">["Args"]>>;
export function grantReferralReward(args: GrantReferralRewardArgs) {
  return supabase.rpc("grant_referral_reward", args);
}

export type VoidReferralRewardArgs = { p_reward_id: string; p_reason: string };
type _CheckVoidReward = Assert<Extends<VoidReferralRewardArgs, Rpc<"void_referral_reward">["Args"]>>;
export function voidReferralReward(args: VoidReferralRewardArgs) {
  return supabase.rpc("void_referral_reward", args);
}

export type VoidReferralArgs = { p_referral_id: string; p_reason: string };
type _CheckVoidReferral = Assert<Extends<VoidReferralArgs, Rpc<"void_referral">["Args"]>>;
export function voidReferral(args: VoidReferralArgs) {
  return supabase.rpc("void_referral", args);
}
