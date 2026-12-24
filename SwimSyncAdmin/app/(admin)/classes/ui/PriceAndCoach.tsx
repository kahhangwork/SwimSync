import { priceFrom, priceProblem } from "@/lib/classPrice";
import { coachLabels } from "@/lib/personLabels";
import type { useTermChange } from "../domain/useTermChange";
import type { ClassRow, Coach } from "../types";
import { lengthFrom, lengthProblem, minutesBetween } from "../domain/classLength";
import { TermChange } from "./TermChange";

export type PriceChange = ReturnType<typeof useTermChange<number>>;
export type CoachChange = ReturnType<typeof useTermChange<string>>;
export type LengthChange = ReturnType<typeof useTermChange<number>>;

const FIELD = "w-full rounded-control border border-border-strong bg-surface px-3 py-2.5 text-body focus:outline-none focus:ring-2 focus:ring-primary";
const LABEL = "mb-1.5 block text-body font-medium text-ink-secondary";
const money = (price: number) => `S$${price.toFixed(2)}`;
const minutes = (length: number) => `${length} minutes`;
const PAY_AGAIN = "If coach pay was already calculated for these lessons, calculate it again.";

export function PriceAndCoach({ editing, coaches, price, coach, length, changesLength, seesPrice, locked }: {
  editing: ClassRow;
  coaches: Coach[];
  price: PriceChange | null;
  coach: CoachChange | null;
  length: LengthChange;
  changesLength: boolean;
  seesPrice: boolean;
  locked: boolean;
}) {
  const labels = coachLabels(coaches);
  const nameOf = (id: string) => labels.get(id) ?? "another coach";
  const problem = priceProblem(price?.typed ?? "");
  const lengthWrong = lengthProblem(length.typed ?? "");

  return (
    <fieldset disabled={locked} className="min-w-0 border-t border-divider pt-3">
      <div className="divide-y divide-divider">
        {seesPrice && (
          <TermChange
            label="Price" noun="price" ownerId={editing.id} change={price} show={money} value={priceFrom(price?.typed ?? "")}
            now={editing.price_per_lesson === null ? "" : money(editing.price_per_lesson)}
            suffix={editing.price_per_lesson === null ? "" : " a lesson"}
          >
            <div>
              <label htmlFor="class-new-price" className={LABEL}>New price (S$)</label>
              <input id="class-new-price" inputMode="decimal" placeholder="40" value={price?.typed ?? ""} disabled={price?.saving}
                aria-invalid={!!problem} aria-describedby={problem ? "class-new-price-problem" : undefined}
                onChange={(e) => price?.setTyped(e.target.value)} className={FIELD} />
              {problem && <p id="class-new-price-problem" className="mt-1 text-label text-status-danger-text">{problem}</p>}
            </div>
          </TermChange>
        )}
        <TermChange
          label="Coach" noun="coach" ownerId={editing.id} change={coach} show={nameOf} value={coach?.typed || null}
          now={editing.coach_name}
          afterSave={PAY_AGAIN}
        >
          <div>
            <label htmlFor="class-new-coach" className={LABEL}>New coach</label>
            <select id="class-new-coach" value={coach?.typed ?? ""} disabled={coach?.saving} onChange={(e) => coach?.setTyped(e.target.value)} className={FIELD}>
              <option value="">Choose a coach…</option>
              {coaches.filter((c) => !c.disabled).map((c) => <option key={c.id} value={c.id}>{labels.get(c.id)}</option>)}
            </select>
          </div>
        </TermChange>
        <TermChange
          label="Length" noun="length" ownerId={editing.id} change={length} readOnly={!changesLength} show={minutes} value={lengthFrom(length.typed ?? "")}
          now={minutes(minutesBetween(editing.start_time, editing.end_time))}
          afterSave={PAY_AGAIN}
        >
          <div>
            <label htmlFor="class-new-length" className={LABEL}>New length (minutes)</label>
            <input id="class-new-length" inputMode="numeric" placeholder="45" value={length.typed ?? ""} disabled={length.saving}
              aria-invalid={!!lengthWrong} aria-describedby={lengthWrong ? "class-new-length-problem" : undefined}
              onChange={(e) => length.setTyped(e.target.value)} className={FIELD} />
            {lengthWrong && <p id="class-new-length-problem" className="mt-1 text-label text-status-danger-text">{lengthWrong}</p>}
          </div>
        </TermChange>
      </div>
    </fieldset>
  );
}
