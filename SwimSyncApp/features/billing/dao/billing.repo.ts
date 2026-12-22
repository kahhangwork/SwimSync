import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

type Session = { id: string };

export const fetchParentId = (session: Session) =>
  supabase
    .from("parents")
    .select("id")
    .eq("profile_id", session.id)
    .single();

export const fetchInvoices = (parentId: string) =>
  supabase
    .from("invoices")
    .select("id, reference_number, billing_month, gross_amount, package_applied, credit_applied, net_amount, status, paid_claimed_at, due_date, is_overdue, tenant_id, tenants(display_name)")
    .eq("parent_id", parentId)
    .order("billing_month", { ascending: false });

export const fetchCreditNotes = (parentId: string) =>
  supabase
    .from("credit_notes")
    .select("id, reference_number, amount, issued_at, original_status, corrected_status, reason, applied_to_invoice_id")
    .eq("parent_id", parentId)
    .neq("status", "reversed")
    .order("issued_at", { ascending: false });

export const fetchPackages = () =>
  supabase
    .from("parent_packages")
    .select("id, name, lesson_count, rate_per_lesson, total_value, amount_payable, discount_amount, status, offered_by, expires_on, no_expiry, requested_at, holiday_extension_days, cancel_extension_days, student_id, class_categories(name), tenants(display_name)")
    .in("status", ["pending", "active"])
    .order("requested_at", { ascending: false });

export const fetchProducts = () =>
  supabase
    .from("package_products")
    .select("id, tenant_id, name, lesson_count, rate_per_lesson, validity_weeks, no_expiry, single_child, class_categories!package_products_category_id_fkey(name), tenants!package_products_tenant_id_fkey(display_name)")
    .eq("is_active", true)
    .order("name");

export const fetchChildren = (parentId: string) =>
  supabase
    .from("parent_students")
    .select("students(id, full_name, is_active, tenant_id)")
    .eq("parent_id", parentId);

export const insertPackageRequest = (parentId: string, productId: string, studentId: string | null) =>
  supabase
    .from("parent_packages")
    .insert({ parent_id: parentId, product_id: productId, student_id: studentId })
    .select("id")
    .single();

export const cancelPackageRequest = (pkgId: string) =>
  supabase
    .from("parent_packages")
    .update({ status: "cancelled" })
    .eq("id", pkgId)
    .eq("status", "pending");

export const fetchReferralMemberships = () =>
  supabase
    .from("parent_tenants")
    .select("id, referral_code, referral_code_disabled_at, tenant_id, tenants(display_name)")
    .eq("is_active", true);

export const fetchReferralRewards = () =>
  supabase.from("referral_rewards").select("tenant_id, status");

export type InvoiceListRow = RlsNullable<DataOf<typeof fetchInvoices>[number], "tenants">;
export type PackageListRow = RlsNullable<DataOf<typeof fetchPackages>[number], "tenants" | "class_categories">;
export type ProductListRow = RlsNullable<DataOf<typeof fetchProducts>[number], "tenants" | "class_categories">;
export type ChildLinkRow = RlsNullable<DataOf<typeof fetchChildren>[number], "students">;
export type MembershipRow = RlsNullable<DataOf<typeof fetchReferralMemberships>[number], "tenants">;
