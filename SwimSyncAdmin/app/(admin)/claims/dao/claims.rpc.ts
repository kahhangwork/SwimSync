
import { supabase } from "@/lib/supabase";

export function listClaims() {
  return supabase.rpc("list_student_claims");
}

export function loadLiveBalances() {
  return supabase.rpc("package_live_balances");
}

export function approveClaim(claimId: string) {
  return supabase.rpc("approve_student_claim", { p_claim_id: claimId });
}

export function renameStudent(studentId: string, newName: string) {
  return supabase.rpc("rename_student", {
    p_student_id: studentId,
    p_new_name: newName,
  });
}

export function declineClaim(claimId: string) {
  return supabase.rpc("decline_student_claim", { p_claim_id: claimId });
}

export function undoClaim(claimId: string) {
  return supabase.rpc("undo_student_claim", { p_claim_id: claimId });
}
