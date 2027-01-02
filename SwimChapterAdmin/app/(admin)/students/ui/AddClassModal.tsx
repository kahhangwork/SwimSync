
import { Modal } from "@/components/Modal";
import { ClassOptions, IdenticalClassesNotice } from "@/components/ClassOptions";
import { Button } from "@/components/Button";
import { StartsOnField } from "@/components/StartsOnField";
import type { AddClassState } from "../domain/useAddClass";

export function AddClassModal({ addClass }: { addClass: AddClassState }) {
  const { addClassFor } = addClass;
  const choices = addClass.classOptions.filter((c) => !addClassFor?.classes.some((ec) => ec.id === c.id));
  return (
    <Modal
      title={`Add a class for ${addClassFor?.full_name ?? ""}`}
      open={addClassFor !== null}
      onClose={addClass.close}
    >
      {addClassFor && (
        <div className="space-y-4">
          {addClassFor.classes.length > 0 && (
            <p className="text-body text-ink-secondary">
              Already in{" "}
              <strong>
                {addClassFor.classes.map((c) => c.title).join(", ")}
              </strong>
              . This adds another — it does not move them.
            </p>
          )}
          <label className="block text-body font-medium text-ink-secondary">
            Class
            <select
              value={addClass.addClassChoice}
              onChange={(e) => addClass.setAddClassChoice(e.target.value)}
              className="mt-1 w-full rounded-control border border-border-strong px-3 py-2 text-body"
            >
              <option value="">{addClass.classesLoading ? "Loading classes…" : "Choose a class…"}</option>
              <ClassOptions choices={choices} />
            </select>
          </label>
          <IdenticalClassesNotice choices={choices} />
          {addClass.classLoadError && <p role="alert" className="text-label text-status-danger-text">{addClass.classLoadError}</p>}
          {addClass.addClassChoice && (
            <StartsOnField
              start={addClass.start}
              childName={addClassFor.full_name}
              saveLabel="Add class"
            />
          )}
          <p className="rounded-control border border-border bg-ground px-3 py-2 text-label text-ink-secondary">
            An enrolled child is expected at this class <strong>every week</strong>,
            and an unmarked lesson blocks invoicing for the whole business. For a
            one-off visit, book a make-up instead.
          </p>
          {addClass.addClassError && (
            <p className="rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-body text-status-danger-text">
              {addClass.addClassError}
            </p>
          )}
          <div className="flex gap-3">
            <Button variant="outline" className="flex-1" onClick={addClass.close}>
              Cancel
            </Button>
            <Button
              className="flex-1"
              disabled={addClass.addClassBusy || !addClass.addClassChoice}
              onClick={addClass.handleAddClass}
            >
              {addClass.addClassBusy ? "Adding…" : "Add class"}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
