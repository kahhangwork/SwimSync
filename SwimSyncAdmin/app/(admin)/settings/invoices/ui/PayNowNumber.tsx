import { useState } from "react";
import { Button } from "@/components/Button";
import { ConfirmModal } from "@/components/ConfirmModal";
import { Modal } from "@/components/Modal";
import { FIELD } from "@/components/settings/fields";
import { Tag } from "@/components/ui/Tag";
import { cn } from "@/lib/utils";
import { afterRemoving, NAME, usedOnBills, whileWaiting } from "../domain/payNow";
import type { PayNowModel } from "../domain/usePayNow";
import type { PayNowKind, PayNowNumbers } from "../types";
import { TestQr } from "./TestQr";

const LABEL: Record<PayNowKind, string> = { uen: "PayNow UEN", mobile: "PayNow mobile" };
const EXAMPLE: Record<PayNowKind, string> = { uen: "e.g. 201403121W", mobile: "e.g. 91234567" };

export function PayNowNumber({ kind, numbers, model }: { kind: PayNowKind; numbers: PayNowNumbers; model: PayNowModel }) {
  const { busy, canEdit, problem } = model;
  const [typed, setTyped] = useState("");
  const [changing, setChanging] = useState(false);
  const [asking, setAsking] = useState(false);
  const [testing, setTesting] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const inUse = numbers.inUse[kind];
  const waiting = numbers.waiting[kind];
  const used = usedOnBills(numbers) === kind;
  const typing = canEdit && !waiting && (changing || !inUse);
  const id = `paynow-${kind}`;

  function stopTyping() {
    setTyped("");
    setChanging(false);
    model.clearProblem();
  }

  return (
    <>
      <div data-testid={id} className="space-y-3 px-4 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <div>
            <div className="flex items-center gap-2">
              {typing ? (
                <label htmlFor={id} className="text-body font-medium text-ink">{LABEL[kind]}</label>
              ) : (
                <h3 className="text-body font-medium text-ink">{LABEL[kind]}</h3>
              )}
              {used && <Tag tone="success">Used on bills</Tag>}
              {inUse && !used && <Tag tone="neutral">Spare</Tag>}
            </div>
            <p className="text-body-secondary text-ink-muted">
              {kind === "uen" ? "Used first, if you have both" : "Used only if there is no UEN"}
            </p>
          </div>
          {inUse ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-body font-medium tabular-nums text-ink">{inUse}</span>
              <Button size="sm" variant="outline" onClick={() => setTesting(true)}>Test QR</Button>
              {canEdit && !waiting && !changing && <Button size="sm" variant="outline" disabled={busy} onClick={() => setChanging(true)}>Change</Button>}
              {canEdit && <Button size="sm" variant="danger" disabled={busy} onClick={() => setAsking(true)}>Remove</Button>}
            </div>
          ) : !typing && !waiting ? (
            <span className="text-body text-ink-muted">None</span>
          ) : null}
        </div>

        {typing && (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await model.save(kind, typed)) stopTyping();
            }}
          >
            <input
              id={id}
              type="text"
              autoComplete="off"
              value={typed}
              placeholder={EXAMPLE[kind]}
              disabled={busy}
              aria-invalid={problem?.kind === kind}
              onChange={(e) => {
                setTyped(e.target.value);
                model.clearProblem();
              }}
              className={cn(FIELD, "w-48 placeholder:text-ink-muted")}
            />
            <Button type="submit" disabled={busy || !typed.trim()}>{busy ? "Saving…" : "Save and test"}</Button>
            {inUse && <Button type="button" variant="ghost" disabled={busy} onClick={stopTyping}>Cancel</Button>}
          </form>
        )}

        {waiting && (
          <div className="space-y-3 rounded-card border border-status-warning-border bg-status-warning-bg p-4">
            <p className="text-body font-semibold text-status-warning-text">Check {waiting} before bills use it</p>
            <p className="text-body text-ink">{whileWaiting(kind, numbers)}</p>
            {model.replaced[kind] === waiting && (
            <p role="alert" className="text-body font-semibold text-status-danger-text">This number was changed on another screen. Scan the new QR before you confirm.</p>
          )}
          <TestQr kind={kind} value={waiting} school={numbers.school} onShown={setShown} />
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <Button disabled={busy || shown !== waiting} onClick={() => model.confirm(kind, waiting)}>The name is right</Button>
                <Button variant="outline" disabled={busy} onClick={() => model.discard(kind, waiting)}>Wrong name, discard</Button>
              </div>
            )}
          </div>
        )}

        {problem?.kind === kind && <p role="alert" className="text-body text-status-danger-text">{problem.text}</p>}
      </div>

      <Modal title={`Test ${inUse ?? ""}`} open={testing && !!inUse} onClose={() => setTesting(false)}>
        {inUse && <TestQr kind={kind} value={inUse} school={numbers.school} />}
        <p className="mt-3 text-body text-ink-secondary">
          {used ? "Bills use this number now. If the name is wrong, change or remove it straight away." : "Bills use the UEN, so this is only a spare."}
        </p>
      </Modal>

      <ConfirmModal
        title={`Remove this ${NAME[kind]}?`}
        open={asking && !!inUse}
        no="Keep it"
        yes="Remove"
        wait={busy}
        onNo={() => setAsking(false)}
        onYes={async () => {
          if (inUse) await model.remove(kind, numbers.inUse);
          setAsking(false);
        }}
      >
        <p>{afterRemoving(kind, numbers)}</p>
      </ConfirmModal>
    </>
  );
}
