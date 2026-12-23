import { TablePager } from "@/components/TablePager";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { useRoles } from "../domain/useRoles";
import { RoleGrid } from "./RoleGrid";
import { DeleteRoleModal } from "./DeleteRoleModal";

export function RolesSection({ adminsChanged, onChanged }: { adminsChanged: number; onChanged: () => void }) {
  const p = useRoles(adminsChanged, onChanged);

  return (
    <section>
      <SectionHeading
        className="mb-4"
        action={p.canEdit ? <Button onClick={p.openNew}>New role</Button> : undefined}
      >
        Roles
      </SectionHeading>

      {!p.canEdit && !p.loading && !p.failed && (
        <p className="mb-4 text-body text-ink-muted">Only the business owner can change roles.</p>
      )}

      {p.notice && <p role="status" className="mb-3 text-body">{p.notice}</p>}
      {p.loading && !p.nothingLoaded && <p className="mb-3 text-body text-ink-muted">Updating roles…</p>}
      {p.failed ? (
        <div role="alert">Could not load roles. <Button variant="outline" onClick={p.retry}>Retry</Button></div>
      ) : p.nothingLoaded ? (
        <p className="text-ink-muted">Loading…</p>
      ) : (
        <>
          <input aria-label="Search roles" value={p.table.search} onChange={e => p.table.onSearch(e.target.value)}
            placeholder="Search roles" className="mb-4 h-9 rounded-control border border-border-strong bg-surface px-3 text-body" />
          {!p.table.total && <p>{p.table.narrowed ? "No matching roles." : "No roles."}</p>}
          <div className="grid gap-4 md:grid-cols-2">
            {p.table.visible.map((role) => (
              <div key={role.id} role="group" aria-label={role.name} className="rounded-card border border-border bg-surface p-4">
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-headline font-semibold text-ink">{role.name}</h3>
                    <p className="text-label text-ink-muted">
                      {role.holders === 0 ? "Nobody holds this role" : `${role.holders} admin${role.holders === 1 ? "" : "s"}`}
                    </p>
                  </div>
                  {p.canEdit && (
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="outline" aria-label={`Edit role ${role.name}`} onClick={() => p.openEdit(role)}>Edit</Button>
                      <RowMenu>
                        {role.holders === 0 && (
                          <RowMenuItem destructive onClick={() => p.askRemove(role)}>
                            Delete
                          </RowMenuItem>
                        )}
                      </RowMenu>
                    </div>
                  )}
                </div>
                <RoleGrid grid={role.grid} />
              </div>
            ))}
          </div>
          <TablePager {...p.table.pager} />
        </>
      )}

      <Modal
        title={p.editing === "new" ? "New role" : "Edit role"}
        dismissDisabled={p.saving}
        open={p.editing !== null}
        onClose={() => p.setEditing(null)}
      >
        <fieldset aria-label="Role editor" disabled={p.saving} className="min-w-0 space-y-4">
          <label className="block text-body">
            <span className="mb-1 block font-medium text-ink-secondary">Name</span>
            <input
              aria-label="Role name"
              className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
              value={p.draftName}
              onChange={(e) => p.setDraftName(e.target.value)}
            />
          </label>
          <RoleGrid grid={p.draftGrid} saved={p.saved} onChange={p.setDraftGrid} />
          {p.saveError && <p className="text-body text-status-danger-text">{p.saveError}</p>}
          <div className="flex gap-3">
            <Button variant="outline" className="flex-1" onClick={() => p.setEditing(null)}>Cancel</Button>
            <Button className="flex-1" disabled={p.saving} onClick={p.save}>
              {p.saving ? "Saving…" : "Save role"}
            </Button>
          </div>
        </fieldset>
      </Modal>

      <DeleteRoleModal
        role={p.deleteTarget}
        onClose={() => p.setDeleteTarget(null)}
        deleting={p.deleting}
        deleteError={p.deleteError}
        onConfirm={p.confirmRemove}
      />
    </section>
  );
}
