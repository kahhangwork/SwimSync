import { supabase } from "@/lib/supabase";

export const recordInvitedPrivacy = () => supabase.rpc("record_my_privacy", { p_accepted: true });
