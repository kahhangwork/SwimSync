
import { InfoTip } from "@/components/ui/InfoTip";
import { PhoneInput } from "@/components/PhoneInput";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { Field } from "./Field";
import type { RoleOption } from "../types";

type Props = {
  open: boolean;
  onClose: () => void;
  name: string;
  setName: (v: string) => void;
  email: string;
  setEmail: (v: string) => void;
  phone: string;
  setPhone: (v: string) => void;
  isCoachInvite: boolean;
  setIsCoachInvite: (v: boolean) => void;
  assignable: RoleOption[];
  roleId: string | null;
  setRoleId: (v: string) => void;
  inviting: boolean;
  inviteError: string | null;
  handleInvite: () => void;
};

export function InviteAdminModal(p: Props) {
  return (
    <Modal title="Invite an admin" open={p.open} onClose={p.onClose}>
      <div className="space-y-4">
        <p className="text-body text-ink-muted">
          They’ll receive an email link to set their password.<InfoTip about="admin roles" text="The role controls what this admin can view and change. Manage permissions under Roles." />
        </p>
        <Field
          label="Full Name"
          placeholder="Priya Nair"
          value={p.name}
          onChange={p.setName}
        />
        <Field
          label="Email"
          placeholder="admin@example.com"
          type="email"
          value={p.email}
          onChange={p.setEmail}
        />
        <div className="text-body font-medium">Phone (optional)<PhoneInput value={p.phone} onChange={p.setPhone} label="Phone" placeholder="9123 4567" /></div>
        <label className="block text-body">
          <span className="mb-1 block font-medium text-ink-secondary">Role</span>
          <select
            aria-label="Role"
            className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
            value={p.roleId ?? ""}
            onChange={(e) => p.setRoleId(e.target.value)}
          >
            {!p.roleId && <option value="">Choose a role</option>}
            {p.assignable.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-body text-ink-secondary">
          <input
            type="checkbox"
            checked={p.isCoachInvite}
            onChange={(e) => p.setIsCoachInvite(e.target.checked)}
            className="h-4 w-4 rounded-control border-border-strong text-primary focus:ring-primary"
          />
          They also teach — create a coach account too
        </label>

        {p.inviteError && (
          <p className="text-body text-status-danger-text bg-status-danger-bg rounded-card px-3 py-2">
            {p.inviteError}
          </p>
        )}

        <div className="flex gap-3 pt-2">
          <Button variant="outline" className="flex-1" onClick={p.onClose}>
            Cancel
          </Button>
          <Button className="flex-1" disabled={p.inviting} onClick={p.handleInvite}>
            {p.inviting ? "Inviting…" : "Send invite"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
