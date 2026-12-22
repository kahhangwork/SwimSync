import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import type { useCoachRates } from "../domain/useCoachRates";

const field =
  "mt-1.5 w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-body focus:outline-none focus:ring-2 focus:ring-primary";
const label = "block text-body font-medium text-ink-secondary";

export function RateModal({ model: p }: { model: ReturnType<typeof useCoachRates> }) {
  const coach = p.rateFor;
  if (!coach) return null;
  return (
    <Modal
      title={`${coach.rate || coach.nextRates.length ? "Change rate" : "Set a rate"} for ${coach.name}`}
      open
      onClose={p.closeRate}
      dismissDisabled={p.busy}
    >
      <fieldset disabled={p.busy} className="min-w-0 space-y-4">
        <label className={label}>
          Rate type
          <select
            value={p.rateRole}
            onChange={(e) => p.changeRole(e.target.value as "main" | "shadow")}
            className={field}
          >
            <option value="main">Teaching rate</option>
            <option value="shadow">Shadow rate</option>
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>
            Amount (S$)
            <input
              type="number"
              step="0.01"
              placeholder="30.00"
              value={p.rateAmount}
              onChange={(e) => p.setRateAmount(e.target.value)}
              className={field}
            />
          </label>
          <label className={label}>
            Per (minutes)
            <input
              type="number"
              value={p.rateUnit}
              onChange={(e) => p.setRateUnit(e.target.value)}
              className={field}
            />
          </label>
        </div>
        <label className={label}>
          From
          <input
            type="date"
            value={p.rateFrom}
            onChange={(e) => p.setRateFrom(e.target.value)}
            className={field}
          />
        </label>

        {p.message && (
          <p role="alert" className="text-body text-status-danger-text bg-status-danger-bg rounded-card px-3 py-2">
            {p.message}
          </p>
        )}

        <div className="flex gap-3 pt-2">
          <Button variant="outline" className="flex-1" onClick={p.closeRate}>
            Cancel
          </Button>
          <Button className="flex-1" onClick={() => p.handleSaveRate(coach.id)}>
            Save
          </Button>
        </div>
      </fieldset>
    </Modal>
  );
}
