import { supabase } from "@/lib/supabase";

export function loadLengths(classId: string) {
  return supabase.from("class_lengths").select("effective_from, minutes").eq("class_id", classId);
}
