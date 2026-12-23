"use client";

import { PageHeader } from "@/components/PageHeader";
import { useUnassigned } from "./domain/useUnassigned";
import { UnassignedToolbar } from "./ui/UnassignedToolbar";
import { UnassignedTable } from "./ui/UnassignedTable";
import { AssignModal } from "./ui/AssignModal";

export default function UnassignedPage() {
  const p = useUnassigned();

  return (
    <div>
      <PageHeader title="No class yet" />

      <UnassignedToolbar model={p} />

      <UnassignedTable model={p} />

      <AssignModal
        assignModal={p.assignModal}
        onClose={p.closeAssign}
        coaches={p.coaches}
        classOptions={p.classOptions}
        selectedCoachId={p.selectedCoachId}
        selectCoach={p.selectCoach}
        selectedClassId={p.selectedClassId}
        setSelectedClassId={p.setSelectedClassId}
        start={p.start}
        assigning={p.assigning}
        assignError={p.assignError}
        handleAssign={p.handleAssign}
      />
    </div>
  );
}
