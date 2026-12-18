import { supabase } from "@/lib/supabase";
import { ilikeContains } from "@/lib/tableSearch";
import { ROW_LIMIT } from "../constants";
import type { SearchField } from "../types";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

type NoteSelected = DataOf<typeof loadNotes>[number];
type NoteParent = NonNullable<NoteSelected["parents"]>;
export type NoteSelectRow = RlsNullable<
  Omit<NoteSelected, "parents"> & { parents: RlsNullable<NoteParent, "profiles"> | null },
  "students"
>;

export function getAuthUser() {
  return supabase.auth.getUser();
}

export function loadViewerProfile(userId: string) {
  return supabase
    .from("profiles")
    .select("role, tenant_id, admin_disabled_at")
    .eq("id", userId)
    .maybeSingle();
}

export function loadNotes(term: string, searchField: SearchField) {
  const parentEmbed =
    term !== "" && searchField === "parent"
      ? "parents!inner(profiles!inner(full_name))"
      : "parents(profiles(full_name))";

  let query = supabase
    .from("credit_notes")
    .select(
      `id, reference_number, amount, reason, status, applied_to_invoice_id, issued_at, student_name, email_sent_at, credit_note_email_state, tenant_id, credit_applications(credit_note_id, reversed_at), students(id, full_name), ${parentEmbed}`
    )
    .order("issued_at", { ascending: false })
    .limit(ROW_LIMIT);

  if (term !== "") {
    if (searchField === "parent") {
      query = query.ilike("parents.profiles.full_name", ilikeContains(term));
    } else if (searchField === "reference") {
      query = query.ilike("reference_number", ilikeContains(term));
    } else {
      query = query.ilike("student_name", ilikeContains(term));
    }
  }

  return query;
}

export const countNotes = () => supabase.from("credit_notes").select("id", { count: "exact", head: true });
