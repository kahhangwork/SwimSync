import type { PayeeTenant } from "../types";

export function embeddedTenant(
  row: { tenants?: PayeeTenant | PayeeTenant[] | null } | null | undefined
): PayeeTenant | null {
  const t = Array.isArray(row?.tenants) ? row.tenants[0] : row?.tenants;
  return t ?? null;
}
