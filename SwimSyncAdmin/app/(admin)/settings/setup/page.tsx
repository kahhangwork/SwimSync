"use client";

import { PageHeader } from "@/components/PageHeader";
import { useSetupChecklist } from "./domain/useSetup";
import { SetupSteps } from "./ui/SetupSteps";

export default function SetupPage() {
  const checklist = useSetupChecklist();

  return (
    <div>
      <PageHeader title="Setup checklist" />
      <SetupSteps {...checklist} />
    </div>
  );
}
