import { InfoTip } from "@/components/ui/InfoTip";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import type { LevelsState } from "../domain/useLevels";

export function LevelFormModal(p: { l: LevelsState }) {
  return (
    <Modal
      open={p.l.creating || p.l.editing !== null}
      onClose={p.l.close}
      title={p.l.editing ? "Edit level" : "Add level"}
    >
      <div className="space-y-4">
        <div>
          <label className="mb-1 block text-body font-medium text-ink-secondary">
            Level name
          </label>
          <input
            value={p.l.label}
            onChange={(e) => p.l.setLabel(e.target.value)}
            placeholder="Seahorse"
            className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
          />
        </div>
        <div>
          <label htmlFor="level-order" className="inline-block text-body font-medium text-ink-secondary mb-1">Order</label>
          <InfoTip about="Order" text="Levels follow this order instead of alphabetical order." />
          <input id="level-order"
            value={p.l.sortOrder}
            onChange={(e) => p.l.setSortOrder(e.target.value)}
            inputMode="numeric"
            className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
          />
          <p className="mt-1 text-label text-ink-muted">
            Lowest first.
          </p>
        </div>
        <div>
          <label htmlFor="level-note" className="inline-block text-body font-medium text-ink-secondary mb-1">Note <span className="font-normal text-ink-muted">(optional)</span></label>
          <InfoTip about="Notes" text="Add progression rules here. List individual skills on the previous screen." />
          <input id="level-note"
            value={p.l.note}
            onChange={(e) => p.l.setNote(e.target.value)}
            placeholder="Progress to B3 upon completing T4"
            className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
          />
        </div>

        {p.l.error && <p className="text-body text-status-danger-text">{p.l.error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={p.l.close} disabled={p.l.busy}>
            Cancel
          </Button>
          <Button onClick={p.l.save} disabled={p.l.busy}>
            {p.l.busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
