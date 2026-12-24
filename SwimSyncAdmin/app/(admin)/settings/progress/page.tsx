"use client";

import { PageHeader } from "@/components/PageHeader";
import { ProgressSettingsForm } from "./ui/ProgressSettingsForm";

export default function ProgressSettingsPage() {
  return (
    <div>
      <PageHeader title="Update schedule" />
      <ProgressSettingsForm />
    </div>
  );
}
