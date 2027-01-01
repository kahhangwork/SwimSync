import { supabase } from "@/lib/supabase";
import type { PayNowKind, PayNowNumbers } from "../types";

export const loadNumbers = (tenantId: string) =>
  supabase.from("tenants").select("display_name, paynow_uen, paynow_mobile, paynow_qr_url").eq("id", tenantId).single();

export const loadWaiting = (tenantId: string) =>
  supabase.from("paynow_checks").select("kind, value").eq("tenant_id", tenantId);

export const removeNumber = (tenantId: string, kind: PayNowKind, seen: PayNowNumbers["inUse"]) => {
  const change = supabase.from("tenants").update(kind === "uen" ? { paynow_uen: null } : { paynow_mobile: null }).eq("id", tenantId);
  const sameUen = seen.uen === null ? change.is("paynow_uen", null) : change.eq("paynow_uen", seen.uen);
  return (seen.mobile === null ? sameUen.is("paynow_mobile", null) : sameUen.eq("paynow_mobile", seen.mobile)).select("id").single();
};
