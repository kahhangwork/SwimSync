import { supabase } from "@/lib/supabase";

export const fetchInvitedChildName = () =>
  supabase
    .from("students")
    .select("full_name")
    .limit(1);

export const updateInvitedProfile = (
  userId: string,
  fields: { full_name: string; phone: string | null }
) =>
  supabase
    .from("profiles")
    .update(fields)
    .eq("id", userId).select("id").single();
