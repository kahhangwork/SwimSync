"use client";


import { PageHeader } from "@/components/PageHeader";
import { useParents } from "./domain/useParents";
import { ParentsToolbar } from "./ui/ParentsToolbar";
import { ParentsTable } from "./ui/ParentsTable";
import { FamilyStatusModal } from "./ui/FamilyStatusModal";

export default function ParentsPage() {
  const p = useParents();

  return (
    <div>
      <PageHeader
        title="Parents"
        subtitle={`${p.families.length} ${p.families.length === 1 ? "family" : "families"} at this business`}
      />

      <ParentsToolbar
        search={p.search}
        setSearch={p.setSearch}
        showInactive={p.showInactive}
        setShowInactive={p.setShowInactive}
      />

      <ParentsTable
        filtered={p.filtered}
        loading={p.loading}
        pkgByParent={p.pkgByParent}
        openModal={p.openModal}
      />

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
