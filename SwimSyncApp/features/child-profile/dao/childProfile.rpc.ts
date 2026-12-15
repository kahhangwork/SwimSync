import { supabase } from "@/lib/supabase";

export const fetchPackageCoverage = () => supabase.rpc("student_package_coverage");
