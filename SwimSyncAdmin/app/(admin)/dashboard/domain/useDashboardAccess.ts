"use client";

import { usePermissions } from "@/components/PermissionsProvider";
import { can } from "@/lib/permissions";

export function useDashboardAccess() {
  const { perms } = usePermissions();
  return {
    showBilling: can(perms, "billing", "view"),
    canEditProfile: can(perms, "profile", "edit"),
  };
}
