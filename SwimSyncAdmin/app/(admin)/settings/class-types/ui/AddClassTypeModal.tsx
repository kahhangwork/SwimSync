import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { FIELD } from "@/components/settings/fields";
import { cn } from "@/lib/utils";
import type { ClassTypesState } from "../domain/useClassTypes";

export function AddClassTypeModal({ c }: { c: ClassTypesState }) {
  return (
    <Modal title="Add class type" open={c.adding} onClose={c.close} dismissDisabled={c.busy}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await c.add();
        }}
      >
        <label htmlFor="class-type-name" className="mb-1 block text-body font-medium text-ink-secondary">Name</label>
        <input
          id="class-type-name"
          value={c.name}
          disabled={c.busy}
          onChange={(e) => c.setName(e.target.value)}
          placeholder="Group"
          className={cn(FIELD, "w-full")}
        />
        {c.error && <p role="alert" className="mt-2 text-body text-status-danger-text">{c.error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={c.busy} onClick={c.close}>Cancel</Button>
          <Button type="submit" disabled={c.busy || !c.name.trim()}>{c.busy ? "Adding…" : "Add"}</Button>
        </div>
      </form>
    </Modal>
  );
}
