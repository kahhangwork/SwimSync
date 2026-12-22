import { ListCount } from "@/components/ListCount";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { usePageCount } from "@/components/usePageCount";
import { useAdmins } from "../domain/useAdmins";
import { InviteAdminButton } from "./InviteAdminButton";
import { InviteLinkWarning } from "./InviteLinkWarning";
import { AdminsTable } from "./AdminsTable";
import { InviteAdminModal } from "./InviteAdminModal";
import { DeleteAdminModal } from "./DeleteAdminModal";

export function AdminsSection({ rolesChanged, onChanged }: { rolesChanged: number; onChanged: () => void }) {
  const p = useAdmins(rolesChanged, onChanged);
  const count = usePageCount(p.admins.length, { loading: p.loading, failed: p.loadFailed });

  return (
    <section className="mb-10">
      <SectionHeading
        className="mb-2"
        action={p.canManage && p.assignable.length > 0 ? <InviteAdminButton onOpen={p.openInvite} /> : undefined}
      >
        Admins
      </SectionHeading>
      <ListCount noun="admins" total={count} className="mb-4" />

      {p.pageError && (
        <p className="mb-4 text-body text-status-danger-text bg-status-danger-bg rounded-card px-3 py-2">
          {p.pageError}
        </p>
      )}

      {p.inviteLinkWarning && (
        <InviteLinkWarning
          link={p.inviteLinkWarning}
          onDismiss={() => p.setInviteLinkWarning(null)}
        />
      )}

      {p.loadFailed && (
        <button type="button" className="font-semibold text-primary" onClick={p.reload}>Retry</button>
      )}
      <div hidden={p.loadFailed}>
        <AdminsTable
          admins={p.admins}
          loading={p.loading}
          isOwner={p.canManage}
          roles={p.roles}
          assignable={p.assignable}
          changeRole={p.changeRole}
          busyRow={p.busyRow}
          rowAction={p.rowAction}
          openDelete={p.openDelete}
        />
      </div>

      <InviteAdminModal
        open={p.showInvite}
        onClose={() => p.setShowInvite(false)}
        name={p.name}
        setName={p.setName}
        email={p.email}
        setEmail={p.setEmail}
        phone={p.phone}
        setPhone={p.setPhone}
        isCoachInvite={p.isCoachInvite}
        setIsCoachInvite={p.setIsCoachInvite}
        assignable={p.assignable}
        roleId={p.inviteRoleId}
        setRoleId={p.setInviteRoleId}
        inviting={p.inviting}
        inviteError={p.inviteError}
        handleInvite={p.handleInvite}
      />

      <DeleteAdminModal
        deleteTarget={p.deleteTarget}
        onClose={() => p.setDeleteTarget(null)}
        deleteWord={p.deleteWord}
        setDeleteWord={p.setDeleteWord}
        deleting={p.deleting}
        deleteError={p.deleteError}
        handleDelete={p.handleDelete}
      />
    </section>
  );
}
