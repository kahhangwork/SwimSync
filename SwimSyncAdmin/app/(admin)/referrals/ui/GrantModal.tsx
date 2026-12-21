import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import type { Membership } from "../types";

export function GrantModal({
  open,
  error,
  onClose,
  memberships,
  grantParent,
  setGrantParent,
  grantReason,
  setGrantReason,
  busy,
  onGrant,
}: {
  open: boolean;
  error: string | null;
  onClose: () => void;
  memberships: Membership[];
  grantParent: string;
  setGrantParent: (v: string) => void;
  grantReason: string;
  setGrantReason: (v: string) => void;
  busy: boolean;
  onGrant: () => void;
}) {
  const selected = memberships.some(m => m.parent_id === grantParent) ? grantParent : "";
  return (
    <Modal help={{ about: "goodwill discounts", text: "Use a goodwill discount if someone forgot their code. It joins the same queue as earned rewards." }} title="Grant a referral reward" dismissDisabled={busy} open={open} onClose={onClose}>
      {error && <p role="alert" className="text-status-danger-text">{error}</p>}
      <div className="mb-3">
        <div className="text-label font-semibold text-ink-muted mb-1">Family</div>
        <select
          disabled={busy}
          value={selected}
          onChange={(e) => setGrantParent(e.target.value)}
          className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
        >
          <option value="">Choose a family…</option>
          {memberships.map((m) => (
            <option key={m.parent_id} value={m.parent_id}>{m.name}</option>
          ))}
        </select>
      </div>
      <div className="mb-4">
        <div className="text-label font-semibold text-ink-muted mb-1">Reason</div>
        <input
          disabled={busy}
          value={grantReason}
          onChange={(e) => setGrantReason(e.target.value)}
          placeholder="Goodwill"
          className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button onClick={onGrant} disabled={busy || !selected}>Grant</Button>
      </div>
    </Modal>
  );
}
