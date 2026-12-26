"use client";

import { usePermissions } from "@/components/PermissionsProvider";
import { can, type AdminArea } from "@/lib/permissions";

export function useDashboardAccess() {
  const { perms, status, tenantId } = usePermissions();
  return {
    tenantId: status === "ready" ? tenantId : null,
    allowed: (area: AdminArea) => can(perms, area, "view"),
    canFollowUp: can(perms, "packages", "edit"),
    canReviewHolidays: can(perms, "operations", "edit"),
  };
}

export type DashboardAccess = ReturnType<typeof useDashboardAccess>;
