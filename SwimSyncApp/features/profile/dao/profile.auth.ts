import { supabase } from "@/lib/supabase";

export const signOut = () => supabase.auth.signOut();
