import { useState } from "react";
import { RolesSection } from "../../roles/ui/RolesSection";
import { AdminsSection } from "./AdminsSection";

export function AdminsAndRoles() {
  const [adminsChanged, setAdminsChanged] = useState(0);
  const [rolesChanged, setRolesChanged] = useState(0);

  return (
    <>
      <AdminsSection rolesChanged={rolesChanged} onChanged={() => setAdminsChanged((n) => n + 1)} />
      <RolesSection adminsChanged={adminsChanged} onChanged={() => setRolesChanged((n) => n + 1)} />
    </>
  );
}
