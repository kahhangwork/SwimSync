import { supabase } from "@/lib/supabase";

export const loadLowCoverage = (parentIds: string[]) =>
  supabase.rpc("student_package_coverage").in("parent_id", parentIds);
