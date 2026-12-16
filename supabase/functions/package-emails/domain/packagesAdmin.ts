
import type { CallerDb } from "../../_shared/clientBrands.ts";
import { hasPackagesEdit, isPlatformAdmin } from "../dao/packageEmails.rpc.ts";

export async function packagesAdmin(
  anon: CallerDb,
  tenantId: string,
): Promise<boolean> {
  const [{ data: isPlatform }, { data: hasArea }] = await Promise.all([
    isPlatformAdmin(anon),
    hasPackagesEdit(anon, tenantId),
  ]);
  return isPlatform === true || hasArea === true;
}
