import { supabase } from "@/lib/supabase";

export type AddChildArgs = {
  p_tenant_id: string | null;
  p_full_name: string;
  p_date_of_birth: string;
  p_gender: string;
  p_notes: string | null;
  p_mode: "check" | "claim_confirmed" | "claim_unsure" | "create_anyway";
  p_candidate_id: string | null;
};

export const addChildOrClaim = (args: AddChildArgs) =>
  supabase.rpc("add_child_or_claim", args);
