import { supabase } from "@/lib/supabase";
import { saveTenantSettings } from "@/lib/tenantSettings.repo";

const PROFILE = "display_name, contact_phone";

export function loadBusinessProfile(tenantId: string) {
  return supabase.from("tenants").select(PROFILE).eq("id", tenantId).single();
}

type Profile = { display_name: string; contact_phone: string | null };

export function saveBusinessProfile(tenantId: string, patch: Partial<Profile>, seen: Partial<Profile>) {
  return saveTenantSettings<Profile>(tenantId, { ...patch, updated_at: new Date().toISOString() }, seen, PROFILE);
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
