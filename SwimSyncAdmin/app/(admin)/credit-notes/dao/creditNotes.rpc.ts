import { supabase } from "@/lib/supabase";

export function studentPackageCoverage() {
  return supabase.rpc("student_package_coverage");
}

export type VoidCreditNoteArgs = { p_note_id: string; p_reason: string };
export function voidCreditNote(args: VoidCreditNoteArgs) {
  return supabase.rpc("void_credit_note", args);
}

export function resendCreditNoteEmail(creditNoteId: string) {
  return supabase.functions.invoke(
    "credit-note-emails",
    { body: { credit_note_id: creditNoteId } }
  );
}
