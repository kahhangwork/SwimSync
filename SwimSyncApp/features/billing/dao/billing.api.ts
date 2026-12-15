import { supabase } from "@/lib/supabase";

export const invokePackageEmail = (packageId: string) =>
  supabase.functions
    .invoke("package-emails", {
      body: { type: "requested", package_id: packageId },
    });
