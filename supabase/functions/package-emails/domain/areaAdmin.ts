
import type { CallerDb } from "../../_shared/clientBrands.ts";
import { hasAreaEdit, isPlatformAdmin } from "../dao/packageEmails.rpc.ts";

export async function areaAdmin(
  anon: CallerDb,
  tenantId: string,
  area: "packages" | "billing",
): Promise<boolean> {
  const [{ data: isPlatform }, { data: hasArea }] = await Promise.all([
    isPlatformAdmin(anon),
    hasAreaEdit(anon, tenantId, area),
  ]);
  return isPlatform === true || hasArea === true;
}
