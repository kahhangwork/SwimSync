import { useState } from "react";
import { Button } from "@/components/Button";
import { ConfirmModal } from "@/components/ConfirmModal";
import type { useJoinCode } from "../domain/useJoinCode";

export function JoinCodeCard({ code, error, regenerating, regenerate, retry, canEdit }: ReturnType<typeof useJoinCode>) {
  const [asking, setAsking] = useState(false);
  return (
    <section className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-card border border-border bg-surface p-4">
      <div>
        <p className="text-body font-medium text-ink-secondary">Parent join code</p>
        <p className="mt-1 text-[2.25rem] font-semibold leading-tight tracking-wide tabular-nums text-ink">{code ?? "—"}</p>
        {error && (
          <p role="alert" className="mt-1 text-body text-status-danger-text">
            {error}
            {code === null && (
              <>
                {" "}
                <button type="button" className="font-semibold text-primary" onClick={retry}>Retry</button>
              </>
            )}
          </p>
        )}
      </div>
      {canEdit && (
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <Button type="button" variant="outline" onClick={() => setAsking(true)} disabled={regenerating || code === null}>
            {regenerating ? "Generating…" : "Generate a new code"}
          </Button>
          <p className="text-label font-normal text-ink-muted">
            The old code stops working. Families who already joined stay.
          </p>
        </div>
      )}
      <ConfirmModal
        open={asking && code !== null}
        title="Replace your join code?"
        no="Keep this code"
        yes="Replace the code"
        onNo={() => setAsking(false)}
        onYes={() => { setAsking(false); void regenerate(); }}
      >
        <p><strong className="text-ink">{code}</strong> stops working at once, and you can&rsquo;t get it back.</p>
        <p>Families who already joined stay. Send the new code to anyone who hasn&rsquo;t joined yet.</p>
      </ConfirmModal>
    </section>
  );
}
