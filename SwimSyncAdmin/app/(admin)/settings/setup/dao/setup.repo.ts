import { supabase } from "@/lib/supabase";

const HEAD = { count: "exact", head: true } as const;

export const loadName = (tenantId: string) =>
  supabase.from("tenants").select("display_name").eq("id", tenantId).single();

export const loadPayNow = (tenantId: string) =>
  supabase.from("tenants").select("paynow_uen, paynow_mobile, paynow_qr_url").eq("id", tenantId).single();

export const countPayNowWaiting = (tenantId: string) =>
  supabase.from("paynow_checks").select("kind", HEAD).eq("tenant_id", tenantId);

export const countLocations = (tenantId: string) =>
  supabase.from("locations").select("id", HEAD).eq("tenant_id", tenantId).is("archived_at", null);

export const countClassTypes = (tenantId: string) =>
  supabase.from("class_categories").select("id", HEAD).eq("tenant_id", tenantId);

export const countCoaches = (tenantId: string) =>
  supabase.from("coaches").select("id", HEAD).eq("tenant_id", tenantId).is("disabled_at", null);

export const countClasses = (tenantId: string) =>
  supabase.from("classes").select("id", HEAD).eq("tenant_id", tenantId).eq("is_active", true);

export const loadClassTypeNames = (tenantId: string) =>
  supabase.from("class_categories").select("id, name").eq("tenant_id", tenantId).order("name");

export const loadPricedClassTypes = (tenantId: string, today: string) =>
  supabase
    .from("class_categories")
    .select("id, trial_rates!inner(id)")
    .eq("tenant_id", tenantId)
    .lte("trial_rates.effective_from", today);

export const loadLevelSkills = (tenantId: string) =>
  supabase.from("tenant_levels").select("label, tenant_level_skills(id)").eq("tenant_id", tenantId).order("sort_order");

export const loadNotUsed = (tenantId: string) =>
  supabase.from("tenants").select("setup_not_used").eq("id", tenantId).single();

export const saveNotUsed = (tenantId: string, read: string[], keys: string[]) =>
  supabase
    .from("tenants")
    .update({ setup_not_used: keys })
    .eq("id", tenantId)
    .filter("setup_not_used", "eq", `{${read.join(",")}}`)
    .select("setup_not_used")
    .single();

export const countPackages = (tenantId: string) =>
  supabase.from("package_products").select("id", HEAD).eq("tenant_id", tenantId).eq("is_active", true);

export const countFamilies = (tenantId: string) =>
  supabase.from("parent_tenants").select("parent_id", HEAD).eq("tenant_id", tenantId).eq("is_active", true);
