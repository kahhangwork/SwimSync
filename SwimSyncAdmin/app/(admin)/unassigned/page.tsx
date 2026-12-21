"use client";

import { PageHeader } from "@/components/PageHeader";
import { ListCount } from "@/components/ListCount";
import { useUnassigned } from "./domain/useUnassigned";
import { UnassignedToolbar } from "./ui/UnassignedToolbar";
import { UnassignedTable } from "./ui/UnassignedTable";
import { AssignModal } from "./ui/AssignModal";

export default function UnassignedPage() {
  const p = useUnassigned();
  const { page, pending, query } = p.list;

  return (
    <div>
      <PageHeader title="Unassigned Children" />

      <UnassignedToolbar model={p} />

      <ListCount
        className="mb-2"
        noun="unassigned children"
        total={pending ? undefined : page?.scopeTotal}
        shown={page?.total}
        narrowed={!!query.search.trim() || Object.keys(query.filters).length > 0}
      />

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
