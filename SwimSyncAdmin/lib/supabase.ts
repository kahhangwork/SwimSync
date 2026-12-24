import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.overrides";
import { fetchAndAnnounce } from "@/lib/countChanges";

export const supabase = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  { global: { fetch: fetchAndAnnounce } }
);
