
import { supabase } from "@/lib/supabase";
import { readTableRows } from "@/lib/readTableRows";
import type { DataOf, RlsNullable, TablesInsert } from "@/lib/database.overrides";

export type CategoryRow = DataOf<typeof loadCategories>[number];
type ParentOptionSelected = DataOf<typeof loadParentOptions>[number];
export type ParentOptionRow = {
  parents: RlsNullable<NonNullable<ParentOptionSelected["parents"]>, "profiles"> | null;
};
type ChildSelected = DataOf<typeof loadChildren>[number];
type ChildStudent = NonNullable<ChildSelected["students"]>;
export type ChildRow = Omit<ChildSelected, "students"> & {
  students: ChildStudent | ChildStudent[] | null;
};


export const loadTenantSettings = (tenantId: string) =>
  supabase
    .from("tenants")
    .select(
      "display_name, default_package_product_id, referral_enabled, referral_discount_type, referral_discount_value"
    )
    .eq("id", tenantId)
    .single();

export const loadLowSettings = (tenantId: string) =>
  supabase
    .from("tenants")
    .select("low_package_lessons, package_expiry_warning_days")
    .eq("id", tenantId)
    .single();

export const loadCategories = () =>
  supabase
    .from("class_categories")
    .select("id, name, default_product_id, default_capacity, classes(id)")
    .order("name");

export const loadParentOptions = () =>
  supabase
    .from("parent_tenants")
    .select("parents(id, profiles(full_name, email))")
    .order("joined_at");

export const loadChildren = () =>
  supabase.from("parent_students").select("parent_id, students(id, full_name, date_of_birth, is_active)");


export const insertCategory = (row: { name: string; tenant_id: string }) =>
  supabase.from("class_categories").insert(row);

export const deleteCategory = (id: string) =>
  supabase.from("class_categories").delete().eq("id", id);

export const updateCategoryDefault = (
  categoryId: string,
  defaultProductId: string | null
) =>
  supabase
    .from("class_categories")
    .update({ default_product_id: defaultProductId })
    .eq("id", categoryId);

export const updateCategoryCapacity = (
  categoryId: string,
  capacity: number | null
) =>
  supabase
    .from("class_categories")
    .update({ default_capacity: capacity })
    .eq("id", categoryId);

export const updateTenantDefaultProduct = (
  tenantId: string,
  defaultProductId: string | null
) =>
  supabase
    .from("tenants")
    .update({ default_package_product_id: defaultProductId })
    .eq("id", tenantId);

export const updateLowPackageLessons = (tenantId: string, value: number) =>
  supabase.from("tenants").update({ low_package_lessons: value }).eq("id", tenantId);

export const updatePackageExpiryDays = (tenantId: string, value: number) =>
  supabase.from("tenants").update({ package_expiry_warning_days: value }).eq("id", tenantId);


export const insertProduct = (row: TablesInsert<"package_products">) =>
  supabase.from("package_products").insert(row);

export const updateProductActive = (id: string, active: boolean) =>
  supabase.from("package_products").update({ is_active: active }).eq("id", id).select("id").single();

export const updateProductSingleChild = (id: string, singleChild: boolean) =>
  supabase.from("package_products").update({ single_child: singleChild }).eq("id", id).select("id").single();


export const insertPurchase = (row: TablesInsert<"parent_packages">) =>
  supabase.from("parent_packages").insert(row).select("id").single();

export const activatePendingPurchase = (id: string, startDate: string) =>
  supabase
    .from("parent_packages")
    .update({ status: "active", start_date: startDate })
    .eq("id", id)
    .eq("status", "pending");

export const cancelPurchase = (id: string) =>
  supabase
    .from("parent_packages")
    .update({ status: "cancelled" })
    .eq("id", id)
    .in("status", ["pending", "active"]);

export const findConvertedReferral = (packageId: string) =>
  supabase
    .from("referrals")
    .select("id")
    .eq("converted_package_id", packageId)
    .eq("status", "converted")
    .maybeSingle();

export const findReferrerReward = (referralId: string) =>
  supabase
    .from("referral_rewards")
    .select("id")
    .eq("referral_id", referralId)
    .eq("kind", "referrer")
    .maybeSingle();

export const loadOfferRow = (offerId: string) =>
  supabase
    .from("parent_packages")
    .select(
      "public_token, reference_number, name, lesson_count, total_value, amount_payable, discount_amount"
    )
    .eq("id", offerId)
    .single();

export const loadPackageEnd = (id: string) =>
  supabase.from("parent_packages").select("expires_on").eq("id", id).single();

export type ExtensionEvent = {
  id: string;
  parent_package_id: string;
  delta_days: number;
  reason: string;
  created_at: string;
};

export const loadManualExtensions = (packageIds: string[]): Promise<ExtensionEvent[]> =>
  readTableRows<ExtensionEvent>(
    (from, to) =>
      supabase
        .from("package_extension_events")
        .select("id, parent_package_id, delta_days, reason, created_at", { count: "exact" })
        .eq("kind", "manual")
        .in("parent_package_id", packageIds)
        .order("created_at")
        .order("id")
        .range(from, to),
    (row) => row.id
  );
