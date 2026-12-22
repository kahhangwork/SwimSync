"use client";

import { PageHeader } from "@/components/PageHeader";
import { useJoinCode } from "./domain/useJoinCode";
import { useParents } from "./domain/useParents";
import { JoinCodeRow } from "./ui/JoinCodeRow";
import { ParentsToolbar } from "./ui/ParentsToolbar";
import { ParentsTable } from "./ui/ParentsTable";
import { FamilyStatusModal } from "./ui/FamilyStatusModal";

export default function ParentsPage() {
  const p = useParents();
  const join = useJoinCode();

  return (
    <div>
      <PageHeader title="Families" />

      <JoinCodeRow {...join} />
      <ParentsToolbar model={p} />
      <ParentsTable model={p} />

      <FamilyStatusModal
        pending={p.pending}
        onClose={() => p.setPending(null)}
        takeChildren={p.takeChildren}
        setTakeChildren={p.setTakeChildren}
        busy={p.busy}
        actionError={p.actionError}
        apply={p.apply}
      />
    </div>
  );
}
