"use client";

import { priceFrom, priceProblem } from "@/lib/classPrice";
import { formatSgDate } from "@/lib/lessonDates";
import { capitalizeDay, formatTime } from "@/lib/utils";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import type { useUnpriced } from "../domain/useUnpriced";
import type { UnpricedClass } from "../types";

export function UnpricedClassesModal({
  fix,
  canSetPrice,
  onSave,
}: {
  fix: ReturnType<typeof useUnpriced>;
  canSetPrice: boolean;
  onSave: (c: UnpricedClass) => void;
}) {
  const { unpriced, uncounted, prices, setPrices, saving, saveError, close } = fix;
  return (
    <Modal title="Cannot generate invoices" open={unpriced.length > 0} onClose={close}>
      <div className="space-y-4">
        <p className="text-body text-ink-secondary">
          {unpriced.length === 1 ? "A class is" : `${unpriced.length} classes are`} still priced S$0, so{" "}
          {unpriced.length === 1 ? "its" : "their"} lessons would be billed at nothing. This run made no invoices.
        </p>

        <ul className="space-y-3">
          {unpriced.map((c) => {
            const problem = priceProblem(prices[c.class_id] ?? "");
            return (
            <li key={c.class_id} className="rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2.5">
              <p className="text-body font-semibold text-ink">{c.class_title}</p>
              {c.day_of_week && c.start_time && (
                <p className="text-label text-ink-secondary">{capitalizeDay(c.day_of_week)} {formatTime(c.start_time)}{c.coach_name && `, ${c.coach_name}`}</p>
              )}
              <p className="mt-0.5 text-label text-ink-secondary">
                {c.lessons} lesson{c.lessons === 1 ? "" : "s"} at S$0, from {formatSgDate(c.first_session_date)}
              </p>
              {canSetPrice && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 text-label text-ink-secondary">
                    S$
                    <input
                      value={prices[c.class_id] ?? ""}
                      onChange={(e) => {
                        const text = e.target.value;
                        setPrices((prev) => ({ ...prev, [c.class_id]: text }));
                      }}
                      disabled={saving !== null}
                      inputMode="decimal"
                      placeholder="0.00"
                      aria-invalid={!!problem}
                      aria-describedby={problem ? `price-problem-${c.class_id}` : undefined}
                      aria-label={`Price per lesson for ${c.class_title}`}
                      className="w-20 rounded-control border border-border-strong bg-surface px-2 py-1.5 text-label"
                    />
                  </div>
                  <Button
                    variant="outline"
                    disabled={saving !== null || priceFrom(prices[c.class_id] ?? "") === null}
                    onClick={() => onSave(c)}
                  >
                    {saving === c.class_id ? "Saving…" : `Set price from ${formatSgDate(c.first_session_date)}`}
                  </Button>
                  {problem && <p id={`price-problem-${c.class_id}`} className="w-full text-label text-status-danger-text">{problem}</p>}
                </div>
              )}
            </li>
            );
          })}
        </ul>

        {uncounted.length > 0 && (
          <p className="text-label text-ink-secondary">
            This check leaves out children with no parent account:{" "}
            {uncounted.map((u) => `${u.student_name ?? "Unnamed child"} (${u.lessons} lesson${u.lessons === 1 ? "" : "s"} from ${formatSgDate(u.earliest_session_date)})`).join(", ")}. Check their classes have a price too.
          </p>
        )}

        {saveError && (
          <p role="alert" className="rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-label text-status-danger-text">
            {saveError}
          </p>
        )}

        <p className="text-label text-ink-secondary">
          {canSetPrice
            ? "The price covers lessons from that date until the class's next price change. Then generate again."
            : "Your role can't set prices. Ask the owner, or someone with both Billing and Pricing access, to press Generate and set it here."}
        </p>
        <Button className="w-full" onClick={close} disabled={saving !== null}>
          Close
        </Button>
      </div>
    </Modal>
  );
}
