"use client";

import { PageHeader } from "@/components/PageHeader";
import { AdminsAndRoles } from "./ui/AdminsAndRoles";

export default function AdminsPage() {
  return (
    <div>
      <PageHeader title="Admins and roles" />
      <AdminsAndRoles />
    </div>
  );
}
