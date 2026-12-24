import { supabase } from "@/lib/supabase";

export const emailPackageRequest = (packageId: string) =>
  supabase.functions.invoke("package-emails", { body: { type: "requested", package_id: packageId } });
