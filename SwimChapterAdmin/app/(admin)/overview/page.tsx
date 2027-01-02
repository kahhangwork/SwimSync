"use client";

import { PageHeader } from "@/components/PageHeader";
import { useOverview } from "./domain/useOverview";
import { OverviewCards } from "./ui/OverviewCards";
import { OverviewTable } from "./ui/OverviewTable";
import { OverviewToolbar } from "./ui/OverviewToolbar";

export default function OverviewPage() {
  const model = useOverview();

  return (
    <div>
      <PageHeader title="Overview" />
      <OverviewCards model={model} />
      <OverviewToolbar model={model} />
      <OverviewTable model={model} />
    </div>
  );
}
