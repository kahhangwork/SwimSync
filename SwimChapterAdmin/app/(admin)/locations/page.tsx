"use client";


import { PageHeader } from "@/components/PageHeader";
import { ListCount } from "@/components/ListCount";
import { usePageCount } from "@/components/usePageCount";
import { Button } from "@/components/Button";
import { useLocations } from "./domain/useLocations";
import { useLocationForm } from "./domain/useLocationForm";
import { LocationsTable } from "./ui/LocationsTable";
import { LocationFormModal } from "./ui/LocationFormModal";
import { RemoveLocationModal } from "./ui/RemoveLocationModal";

export default function LocationsPage() {
  const list = useLocations();
  const { page, query, pending, error } = list.table;
  const count = usePageCount(page?.scopeTotal ?? 0, { loading: pending || !page, failed: error !== null });
  const nextOrder = pending || error !== null ? undefined : page?.summary?.nextOrder;
  const form = useLocationForm({
    nextOrder,
    setBusy: list.setBusy,
    setError: list.setError,
    load: list.load,
  });

  return (
    <div>
      <PageHeader
        title="Locations"
        count={<ListCount noun="locations" total={count} shown={pending ? undefined : page?.total}
          narrowed={!!query.search.trim() || Object.keys(query.filters).length > 0} />}
        action={<Button disabled={nextOrder === undefined} onClick={form.openCreate}>Add location</Button>}
      />

      {list.error &&
        !form.creating &&
        form.editing === null &&
        list.removing === null && (
          <div className="mb-4 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text">
            {list.error}
          </div>
        )}

      <LocationsTable model={list} openEdit={form.openEdit} />

      <LocationFormModal
        open={form.creating || form.editing !== null}
        editing={form.editing}
        close={form.close}
        name={form.name}
        setName={form.setName}
        address={form.address}
        setAddress={form.setAddress}
        notes={form.notes}
        setNotes={form.setNotes}
        sortOrder={form.sortOrder}
        setSortOrder={form.setSortOrder}
        error={list.error}
        busy={list.busy}
        save={form.save}
      />

      <RemoveLocationModal
        removing={list.removing}
        setRemoving={list.setRemoving}
        busy={list.busy}
        remove={list.remove}
      />
    </div>
  );
}
