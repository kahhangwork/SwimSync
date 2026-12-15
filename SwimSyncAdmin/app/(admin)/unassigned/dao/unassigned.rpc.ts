
import { supabase } from "@/lib/supabase";

export function loadCoverage() {
  return supabase.rpc("student_package_coverage");
}
