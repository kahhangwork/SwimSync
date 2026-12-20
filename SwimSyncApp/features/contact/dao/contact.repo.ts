import { supabase } from "@/lib/supabase";

export const fetchParentAddress = (profileId: string) =>
  supabase
    .from("parents")
    .select("address, postal_code")
    .eq("profile_id", profileId)
    .single();

export const fetchProfileContact = (profileId: string) =>
  supabase
    .from("profiles")
    .select("full_name, phone")
    .eq("id", profileId)
    .single();

export const updateParentAddress = (
  profileId: string,
  fields: { address: string | null; postal_code: string | null }
) =>
  supabase
    .from("parents")
    .update(fields)
    .eq("profile_id", profileId).select("id").single();

export const updateProfileContact = (
  profileId: string,
  fields: { full_name: string; phone: string | null }
) =>
  supabase
    .from("profiles")
    .update(fields)
    .eq("id", profileId).select("id").single();
