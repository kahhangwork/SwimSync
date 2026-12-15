import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

export const fetchInvoiceDetail = (id: string) =>
  supabase
    .from("invoices")
    .select(`
      id,
      reference_number,
      billing_month,
      gross_amount,
      package_applied,
      credit_applied,
      balance_adjustment,
      net_amount,
      status,
      generated_at,
      paid_at,
      paid_claimed_at,
      due_date,
      is_overdue,
      tenants(display_name),
      invoice_items(
        id,
        lesson_session_id,
        amount,
        class_title,
        session_date,
        attendance_status,
        student_name,
        students(full_name)
      )
    `)
    .eq("id", id)
    .single();

export const fetchAppliedCreditNotes = (id: string) =>
  supabase
    .from("credit_notes")
    .select("id, reference_number, amount, reason")
    .eq("applied_to_invoice_id", id);

export const fetchPackageApplications = (itemIds: string[]) =>
  supabase
    .from("package_applications")
    .select("invoice_item_id, reversed_at, parent_packages(name)")
    .in("invoice_item_id", itemIds);

export const fetchSessionCoach = (lessonSessionId: string) =>
  supabase
    .from("lesson_sessions")
    .select("classes(coach_id)")
    .eq("id", lessonSessionId)
    .single();

type InvoiceDetailData = DataOf<typeof fetchInvoiceDetail>;
export type InvoiceItemRow = RlsNullable<InvoiceDetailData["invoice_items"][number], "students">;
export type InvoiceRow = Omit<RlsNullable<InvoiceDetailData, "tenants">, "invoice_items"> & {
  invoice_items: InvoiceItemRow[];
};
export type AppliedCreditNoteRow = DataOf<typeof fetchAppliedCreditNotes>[number];
export type SessionCoachRow = RlsNullable<DataOf<typeof fetchSessionCoach>, "classes">;
