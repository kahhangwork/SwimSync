
import { Modal } from "@/components/Modal";
import { useLessonReview } from "@/components/LessonReview";
import { Button } from "@/components/Button";
import type { ChangeChildForm } from "../domain/useChangeChild";

export function ChangeChildModal({ form, busy }: { form: ChangeChildForm; busy: boolean }) {
  const { enabled } = useLessonReview();
  const { target, options, childId, setChildId, changeError, closeChangeChild, saveChangeChild } = form;

  return (
    <Modal open={target !== null} onClose={closeChangeChild} dismissDisabled={enabled && busy} title="Change child">
      {target && (
        <div className="space-y-4">
          <p className="text-body text-ink-secondary">
            {target.name} ({target.reference_number ?? "no reference"}) is for{" "}
            <strong>{target.student_name ?? "one child"}</strong>. Move it to another of{" "}
            {target.parent_name}&rsquo;s children — only while no lesson has drawn from it.
          </p>
          {options.length === 0 ? (
            <p className="text-body text-ink-muted">
              This family has no other active child at your business.
            </p>
          ) : (
            <div>
              <label className="mb-1 block text-body font-medium text-ink-secondary">New child</label>
              <select
                value={childId}
                disabled={enabled && busy}
                onChange={(e) => setChildId(e.target.value)}
                className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
              >
                <option value="">Choose…</option>
                {options.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {changeError && (
            <p className="text-body text-status-danger-text" role="alert">
              {changeError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={closeChangeChild} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={saveChangeChild} disabled={busy || !childId}>
              {enabled ? (busy ? "Reviewing…" : "Review change") : busy ? "Saving…" : "Change child"}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
