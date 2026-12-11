import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import type { RenameChildState } from "../domain/useRenameChild";

// The roster drawer's Rename — same words as the Students page's RenameModal.
export function RenameChildModal({ r }: { r: RenameChildState }) {
  const t = r.target;
  return (
    <Modal title={t ? `Rename ${t.fullName}` : ""} open={t !== null} onClose={r.close}>
      {t && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            r.save();
          }}
        >
          <p className="text-body text-ink-secondary">
            This changes the name shown across SwimSync. Invoices already issued
            keep the name they were billed under.
          </p>
          <label className="block">
            <span className="text-label font-semibold text-ink-secondary">
              Child&apos;s name
            </span>
            <input
              autoFocus
              value={r.name}
              onChange={(e) => r.setName(e.target.value)}
              className="mt-1 w-full rounded-control border border-border-strong px-3 py-2 text-body"
            />
          </label>
          {r.error && (
            <p role="alert" className="rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-label text-status-danger-text">
              {r.error}
            </p>
          )}
          <div className="flex gap-3">
            <Button type="button" variant="outline" className="flex-1" onClick={r.close}>
              Cancel
            </Button>
            <Button type="submit" className="flex-1" disabled={r.busy}>
              {r.busy ? "Saving…" : "Save name"}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
