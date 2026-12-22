import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import type { ClassTypesState } from "../domain/useClassTypes";

export function RemoveClassTypeModal({ c }: { c: ClassTypesState }) {
  const type = c.removing;
  if (!type) return null;
  return (
    <Modal title={`Remove ${type.name}?`} open onClose={c.close} dismissDisabled={c.busy}>
      <p className="text-body text-ink-secondary">
        You can only remove a class type that nothing uses: no classes, packages, trial prices or bookings.
      </p>
      {c.error && <p role="alert" className="mt-2 text-body text-status-danger-text">{c.error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={c.busy} onClick={c.close}>Cancel</Button>
        <Button type="button" variant="danger" disabled={c.busy} onClick={() => c.remove(type)}>{c.busy ? "Removing…" : "Remove"}</Button>
      </div>
    </Modal>
  );
}
