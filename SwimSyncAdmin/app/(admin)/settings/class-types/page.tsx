"use client";

import { Button } from "@/components/Button";
import { ListCount } from "@/components/ListCount";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { useClassTypes } from "./domain/useClassTypes";
import { AddClassTypeModal } from "./ui/AddClassTypeModal";
import { ClassTypesForm } from "./ui/ClassTypesForm";
import { RemoveClassTypeModal } from "./ui/RemoveClassTypeModal";

export default function ClassTypesPage() {
  const c = useClassTypes();
  return (
    <div>
      <PageHeader
        title="Class types"
        help={{ about: "most students", text: "Each class can set a different maximum." }}
        count={<ListCount noun="class types" total={c.types?.length} />}
        action={c.canEdit && c.types && <Button onClick={c.openAdd}>Add class type</Button>}
      />
      {c.status === "loading" && <p className="text-body text-ink-muted">Loading…</p>}
      {c.status === "failed" && (
        <p role="alert" className="text-body text-status-danger-text">
          Could not load class types.{" "}
          <button type="button" className="font-semibold text-primary" onClick={c.retry}>Retry</button>
        </p>
      )}
      {c.types?.length === 0 && <EmptyState title="No class types yet" hint="Add one for each kind of class you teach, such as Group or Private." />}
      {!!c.types?.length && <ClassTypesForm key={c.types.map((t) => t.id).join()} types={c.types} c={c} />}
      <AddClassTypeModal c={c} />
      <RemoveClassTypeModal c={c} />
    </div>
  );
}
