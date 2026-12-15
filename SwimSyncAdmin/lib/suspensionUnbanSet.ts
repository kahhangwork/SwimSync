
export type StaffProfile = {
  id: string;
  email: string | null;
  role: "tenant_admin" | "coach";
  admin_disabled_at: string | null;
};

export function suspensionUnbanSet(
  staff: StaffProfile[],
  disabledCoachProfileIds: Iterable<string>
): StaffProfile[] {
  const disabledCoaches = new Set(disabledCoachProfileIds);
  return staff.filter((s) => {
    if (s.role === "tenant_admin") return s.admin_disabled_at === null;
    return !disabledCoaches.has(s.id);
  });
}
