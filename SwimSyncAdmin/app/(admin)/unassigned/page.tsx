"use client";

import { PageHeader } from "@/components/PageHeader";
import { ListCount } from "@/components/ListCount";
import { usePageCount } from "@/components/usePageCount";
import { useUnassigned } from "./domain/useUnassigned";
import { UnassignedToolbar } from "./ui/UnassignedToolbar";
import { UnassignedTable } from "./ui/UnassignedTable";
import { AssignModal } from "./ui/AssignModal";

export default function UnassignedPage() {
  const p = useUnassigned();
  const count = usePageCount(p.students.length, { loading: p.loading, failed: p.loadFailed });

  return (
    <div>
      <PageHeader title="Unassigned Children" />

      <UnassignedToolbar search={p.search} setSearch={p.setSearch} />

      <ListCount
        className="mb-2"
        noun="unassigned children"
        total={count}
        shown={p.filtered.length}
        narrowed={p.search.trim() !== ""}
      />

      <UnassignedTable
        filtered={p.filtered}
        loading={p.loading}
        covMap={p.covMap}
        openAssign={p.openAssign}
      />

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
