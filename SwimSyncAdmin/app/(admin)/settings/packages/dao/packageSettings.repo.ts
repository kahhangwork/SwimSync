import { supabase } from "@/lib/supabase";
import { saveTenantSettings } from "@/lib/tenantSettings.repo";
import type { PackageSettings } from "../types";

export function loadPackageSettings(tenantId: string) {
  return supabase.from("tenants")
    .select("default_package_product_id, low_package_lessons, package_expiry_warning_days, holiday_extension_days")
    .eq("id", tenantId).single<PackageSettings>();
}

export function savePackageSettings(tenantId: string, patch: Partial<PackageSettings>, seen: Partial<PackageSettings>) {
  return saveTenantSettings<PackageSettings>(tenantId, patch, seen,
    "default_package_product_id, low_package_lessons, package_expiry_warning_days, holiday_extension_days");
}
