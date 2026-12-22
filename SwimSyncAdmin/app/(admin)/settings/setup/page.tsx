"use client";

import { PageHeader } from "@/components/PageHeader";
import { useSetup } from "./domain/useSetup";
import { SetupSteps } from "./ui/SetupSteps";

export default function SetupPage() {
  const steps = useSetup(true);

  return (
    <div>
      <PageHeader title="Setup checklist" />
      <SetupSteps steps={steps} />
    </div>
  );
}
