
import { InfoTip } from "@/components/ui/InfoTip";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/Button";
import type { RenameState } from "../domain/useRename";

export function RenameModal({ rename }: { rename: RenameState }) {
  return (
    <Modal
      title={`Rename ${rename.renameFor?.full_name ?? ""}`}
      open={rename.renameFor !== null}
      onClose={rename.close}
    >
      <div className="space-y-4">
        <p className="text-body text-ink-secondary">
          This updates the name across SwimChapter. Issued invoices keep the original name.<InfoTip about="renaming a child" text="Replace a temporary roster name with the name provided by the parent." />
        </p>
        <label className="block">
          <span className="text-label font-semibold text-ink-secondary">
            Child&apos;s name
          </span>
          <input
            value={rename.renameName}
            onChange={(e) => rename.setRenameName(e.target.value)}
            placeholder="Anya Rahman"
            className="mt-1 w-full rounded-control border border-border-strong px-3 py-2 text-body"
          />
        </label>
        {rename.renameError && (
          <p className="rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-label text-status-danger-text">
            {rename.renameError}
          </p>
        )}
        <Button className="w-full" disabled={rename.renameBusy} onClick={rename.handleRename}>
          {rename.renameBusy ? "Saving…" : "Save name"}
        </Button>
      </div>
    </Modal>
  );
}
