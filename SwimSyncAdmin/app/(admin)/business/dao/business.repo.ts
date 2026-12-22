import { supabase } from "@/lib/supabase";
import { saveTenantSettings } from "@/lib/tenantSettings.repo";

export function loadBusinessName(tenantId: string) {
  return supabase.from("tenants").select("display_name").eq("id", tenantId).single();
}

type Name = { display_name: string };

export function saveBusinessName(tenantId: string, patch: Partial<Name>, seen: Partial<Name>) {
  return saveTenantSettings<Name>(tenantId, { ...patch, updated_at: new Date().toISOString() }, seen, "display_name");
}

export function loadJoinCode(tenantId: string) {
  return supabase.from("tenants").select("join_code").eq("id", tenantId).single();
}

type Logo = { logo_url: string | null };

export function loadLogo(tenantId: string) {
  return supabase.from("tenants").select("logo_url").eq("id", tenantId).single<Logo>();
}

export function saveLogo(tenantId: string, url: string | null) {
  return saveTenantSettings<Logo>(tenantId, { logo_url: url }, {}, "logo_url");
}
