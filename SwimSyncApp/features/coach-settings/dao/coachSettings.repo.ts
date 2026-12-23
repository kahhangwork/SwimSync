import { supabase } from "@/lib/supabase";

type Session = { id: string };

export const fetchCoach = (session: Session) =>
  supabase
    .from("coaches")
    .select("id, tenant_id")
    .eq("profile_id", session.id)
    .single();

export const fetchTenantPaynow = (tenantId: string) =>
  supabase
    .from("tenants")
    .select("display_name, paynow_qr_url, paynow_uen, paynow_mobile")
    .eq("id", tenantId)
    .maybeSingle();

export const fetchProfileRole = (session: Session) =>
  supabase
    .from("profiles")
    .select("role")
    .eq("id", session.id)
    .maybeSingle();

export const fetchCanEditBilling = (tenantId: string) =>
  supabase.rpc("has_admin_area", { p_tenant: tenantId, p_area: "billing", p_level: "edit" });

export const updateTenantQrUrl = (tenantId: string, publicUrl: string) =>
  supabase
    .from("tenants")
    .update({ paynow_qr_url: publicUrl })
    .eq("id", tenantId);
