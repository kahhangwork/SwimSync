import { supabase } from "@/lib/supabase";

export function loadRainPay(tenantId: string) {
  return supabase.from("rain_pay_settings").select("effective_from, pays_coach").eq("tenant_id", tenantId);
}

export type SetRainPayArgs = {
  p_tenant_id: string;
  p_pays: boolean;
  p_from: string;
  p_expected: boolean;
  p_until: string;
};
export function setRainPay(args: SetRainPayArgs) {
  return supabase.rpc("set_rain_pay", args);
}
