import { supabase } from "@/lib/supabase";

export const getSession = () => supabase.auth.getSession();

export const updatePassword = (password: string) =>
  supabase.auth.updateUser({ password });

export const getUser = () => supabase.auth.getUser();

export const signOut = () => supabase.auth.signOut();
