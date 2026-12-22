import { supabase } from "@/lib/supabase";

const HEAD = { count: "exact", head: true } as const;

export const loadName = (tenantId: string) =>
  supabase.from("tenants").select("display_name").eq("id", tenantId).single();

export const loadPayNow = (tenantId: string) =>
  supabase.from("tenants").select("paynow_uen, paynow_mobile, paynow_qr_url").eq("id", tenantId).single();

export const countLocations = (tenantId: string) =>
  supabase.from("locations").select("id", HEAD).eq("tenant_id", tenantId).is("archived_at", null);

export const countClassTypes = (tenantId: string) =>
  supabase.from("class_categories").select("id", HEAD).eq("tenant_id", tenantId);

export const countCoaches = (tenantId: string) =>
  supabase.from("coaches").select("id", HEAD).eq("tenant_id", tenantId).is("disabled_at", null);

export const countClasses = (tenantId: string) =>
  supabase.from("classes").select("id", HEAD).eq("tenant_id", tenantId).eq("is_active", true);

export const countPricedClassTypes = (tenantId: string, today: string) =>
  supabase
    .from("class_categories")
    .select("id, trial_rates!inner(id)", HEAD)
    .eq("tenant_id", tenantId)
    .lte("trial_rates.effective_from", today);

export const countLevels = (tenantId: string) =>
  supabase.from("tenant_levels").select("id", HEAD).eq("tenant_id", tenantId);

export const countPackages = (tenantId: string) =>
  supabase.from("package_products").select("id", HEAD).eq("tenant_id", tenantId).eq("is_active", true);

export const countFamilies = (tenantId: string) =>
  supabase.from("parent_tenants").select("parent_id", HEAD).eq("tenant_id", tenantId).eq("is_active", true);
