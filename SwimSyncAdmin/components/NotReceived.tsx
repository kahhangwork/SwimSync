import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { formatSgStamp } from "@/lib/lessonDates";
import type { NotReceivedState } from "./useNotReceived";

export function NotReceivedModal({ form, after }: { form: NotReceivedState; after: string }) {
  const { target, saving, error, close, confirm } = form;
  return (
    <Modal title="Money not received?" open={target !== null} onClose={close} dismissDisabled={saving}>
      {target && (
        <>
          <p className="text-body text-ink-secondary">
            {target.parent_name} will see that you haven&rsquo;t received S${target.amount.toFixed(2)}, and can pay or press
            &ldquo;I&rsquo;ve paid&rdquo; again. {after}
          </p>
          {error && <p role="alert" className="mt-3 text-body text-status-danger-text">{error}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" disabled={saving} onClick={close}>Go back</Button>
            {!error && <Button disabled={saving} onClick={confirm}>{saving ? "Saving…" : "Yes, not received"}</Button>}
          </div>
        </>
      )}
    </Modal>
  );
}

export function NotReceivedSaved({ form }: { form: NotReceivedState }) {
  if (!form.saved) return null;
  return <p role="status" className="mb-3 text-body text-status-success-text">Saved. The parent can see it.</p>;
}

export function NotReceivedOn({ at }: { at: string | null }) {
  if (!at) return null;
  return <div className="text-label text-ink-muted">Not received, {formatSgStamp(at, { day: "numeric", month: "short" })}</div>;
}
