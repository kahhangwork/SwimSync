import { supabase } from "@/lib/supabase";

export function loadPrices(classId: string) {
  return supabase.from("class_rates").select("effective_from, price_per_lesson").eq("class_id", classId);
}
