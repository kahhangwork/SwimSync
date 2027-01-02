import { useId } from "react";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/Button";
import { personLabels } from "@/lib/personLabels";
import type { useTwoStepReset } from "../domain/useTwoStepReset";

const LABEL = "mb-1.5 block text-body font-medium text-ink";
const FIELD = "w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-body";

export function TwoStepResetModal({ reset }: { reset: ReturnType<typeof useTwoStepReset> }) {
  const { target, admins, choice, approvedBy, saving, error } = reset;
  const id = useId();
  const labels = personLabels((admins ?? []).map((a) => ({ id: a.profile_id, name: a.full_name || a.email, email: a.email })));
  return (
    <Modal title={`Reset two-step sign-in — ${target?.tenantName ?? ""}`} open={target !== null} onClose={reset.close} dismissDisabled={saving}>
      <div className="space-y-4">
        <p className="text-body text-ink-secondary">
          For an admin who lost their phone. This removes their authenticators and signs them out everywhere.
          Make sure the request really came from them.
        </p>
        {admins === null && !error && <p className="text-body text-ink-muted">Loading admins…</p>}
        {admins?.length === 0 && <p className="text-body text-ink-muted">This business has no admins.</p>}
        {admins !== null && admins.length > 0 && (
          <>
            <div>
              <label htmlFor={`${id}-admin`} className={LABEL}>Admin</label>
              <select id={`${id}-admin`} value={choice} onChange={(e) => reset.setChoice(e.target.value)} className={FIELD}>
                <option value="">Choose the admin…</option>
                {admins.map((a) => (
                  <option key={a.profile_id} value={a.profile_id}>
                    {labels.get(a.profile_id)}
                    {a.is_owner ? " — owner" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${id}-approver`} className={LABEL}>Approved by</label>
              <input
                id={`${id}-approver`}
                type="text"
                value={approvedBy}
                onChange={(e) => reset.setApprovedBy(e.target.value)}
                className={FIELD}
              />
            </div>
          </>
        )}
        {error && <p role="alert" className="text-body font-medium text-status-danger-text">{error}</p>}
        <div className="flex gap-3">
          <Button onClick={reset.confirm} disabled={!choice || !approvedBy.trim() || saving}>
            {saving ? "Resetting…" : "Reset two-step sign-in"}
          </Button>
          <Button variant="secondary" onClick={reset.close} disabled={saving}>Cancel</Button>
        </div>
      </div>
    </Modal>
  );
}
