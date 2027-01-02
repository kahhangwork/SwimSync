import { supabase } from "@/lib/supabase";

export const updateProfilePhone = (userId: string, phone: string) =>
  supabase
    .from("profiles")
    .update({ phone })
    .eq("id", userId).select("id").single();

export const updateParentAddress = (
  userId: string,
  fields: { address: string | null; postal_code: string | null }
) =>
  supabase
    .from("parents")
    .update(fields)
    .eq("profile_id", userId);
