
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "./database.overrides.ts";

declare const callerBrand: unique symbol;
declare const serviceBrand: unique symbol;

export type CallerDb = SupabaseClient<Database> & { readonly [callerBrand]: true };
export type ServiceDb = SupabaseClient<Database> & { readonly [serviceBrand]: true };
