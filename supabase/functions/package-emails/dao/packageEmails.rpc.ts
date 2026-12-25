
import type { CallerDb } from "../../_shared/clientBrands.ts";

export function getCallerUser(anon: CallerDb) {
  return anon.auth.getUser();
}

export function isPlatformAdmin(anon: CallerDb) {
  return anon.rpc("is_platform_admin");
}

export function hasAreaEdit(anon: CallerDb, tenantId: string, area: "packages" | "billing") {
  return anon.rpc("has_admin_area", { p_tenant: tenantId, p_area: area, p_level: "edit" });
}
