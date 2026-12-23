"use client";

import { usePermissions } from "@/components/PermissionsProvider";
import { can } from "@/lib/permissions";

export function useInvoiceAccess(isPlatformAdmin: boolean) {
  const { perms } = usePermissions();
  return {
    canChangeDue: can(perms, "billing", "edit") && !isPlatformAdmin,
    canMarkNotReceived: can(perms, "billing", "edit") && !isPlatformAdmin,
    canSetPrice: can(perms, "pricing", "edit"),
  };
}
