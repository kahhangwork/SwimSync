import { supabase } from "@/lib/supabase";

export const fetchPrivacyStep = () => supabase.rpc("my_privacy_step");

export const recordAccepted = () => supabase.rpc("record_my_privacy", { p_accepted: true });
