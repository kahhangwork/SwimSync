import { supabase } from "@/lib/supabase";

export const fetchLoginProfile = (userId: string) =>
  supabase
    .from("profiles")
    .select("role, full_name")
    .eq("id", userId)
    .single();

export const fetchCoachRow = (userId: string) =>
  supabase
    .from("coaches")
    .select("id")
    .eq("profile_id", userId)
    .maybeSingle();
