"use client";


import { PageHeader } from "@/components/PageHeader";
import { ListCount } from "@/components/ListCount";
import { usePageCount } from "@/components/usePageCount";
import { useParents } from "./domain/useParents";
import { ParentsToolbar } from "./ui/ParentsToolbar";
import { ParentsTable } from "./ui/ParentsTable";
import { FamilyStatusModal } from "./ui/FamilyStatusModal";

export default function ParentsPage() {
  const p = useParents();
  const count = usePageCount(p.families.filter((f) => p.showInactive || f.is_active).length, { loading: p.loading, failed: p.loadFailed });

  return (
    <div>
      <PageHeader title="Parents" />

      <ParentsToolbar
        search={p.search}
        setSearch={p.setSearch}
        showInactive={p.showInactive}
        setShowInactive={p.setShowInactive}
      />

      <ListCount
        className="mb-2"
        noun={p.showInactive ? "families" : "active families"}
        total={count}
        shown={p.filtered.length}
        narrowed={p.search.trim() !== ""}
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
