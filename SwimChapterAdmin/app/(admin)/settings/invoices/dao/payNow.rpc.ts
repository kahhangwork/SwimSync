import { supabase } from "@/lib/supabase";
import type { PayNowKind } from "../types";

export const saveNumber = (tenantId: string, kind: PayNowKind, typed: string) =>
  supabase.rpc("save_paynow_number", { p_tenant: tenantId, p_kind: kind, p_value: typed });

export const confirmNumber = (tenantId: string, kind: PayNowKind, tested: string) =>
  supabase.rpc("confirm_paynow_number", { p_tenant: tenantId, p_kind: kind, p_value: tested });

export const discardNumber = (tenantId: string, kind: PayNowKind, shown: string) =>
  supabase.rpc("discard_paynow_number", { p_tenant: tenantId, p_kind: kind, p_value: shown });
