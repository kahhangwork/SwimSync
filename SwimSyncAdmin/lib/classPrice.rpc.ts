import { supabase } from "./supabase";

export const setClassPrice = (args: { p_class_id: string; p_price: number; p_from: string; p_expected: number; p_until?: string }) =>
  supabase.rpc("set_class_price", args);
