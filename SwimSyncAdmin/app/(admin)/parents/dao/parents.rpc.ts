
import { supabase } from "@/lib/supabase";
import { setFamilyActive } from "@/lib/studentStatus";

export function loadLiveBalances() {
  return supabase.rpc("package_live_balances");
}

export function setFamilyActiveDao(
  parentId: string,
  tenantId: string,
  active: boolean,
  childIds: string[]
) {
  return setFamilyActive(supabase, parentId, tenantId, active, childIds);
}
