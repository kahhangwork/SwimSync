"use client";

import { PageHeader } from "@/components/PageHeader";
import { AdminsAndRoles } from "./ui/AdminsAndRoles";

export default function RolesPage() {
  return (
    <div>
      <PageHeader title="Admins and roles" />
      <AdminsAndRoles />
    </div>
  );
}
