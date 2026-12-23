import { priceFrom } from "@/lib/classPrice";
import type { useTermChange } from "../domain/useTermChange";
import type { ClassRow, Coach } from "../types";
import { TermChange } from "./TermChange";

export type PriceChange = ReturnType<typeof useTermChange<number>>;
export type CoachChange = ReturnType<typeof useTermChange<string>>;

const FIELD = "w-full rounded-control border border-border-strong bg-surface px-3 py-2.5 text-body focus:outline-none focus:ring-2 focus:ring-primary";
const LABEL = "mb-1.5 block text-body font-medium text-ink-secondary";
const money = (price: number) => `S$${price.toFixed(2)}`;

export function PriceAndCoach({ editing, coaches, price, coach, seesPrice, locked }: {
  editing: ClassRow;
  coaches: Coach[];
  price: PriceChange | null;
  coach: CoachChange | null;
  seesPrice: boolean;
  locked: boolean;
}) {
  const nameOf = (id: string) => coaches.find((c) => c.id === id)?.full_name ?? "another coach";

  return (
    <fieldset disabled={locked} className="min-w-0 border-t border-divider pt-3">
      <p className="text-label text-ink-muted">Price and coach each have their own save.</p>
      <div className="divide-y divide-divider">
        {seesPrice && (
          <TermChange
            label="Price" noun="price" classId={editing.id} change={price} show={money} value={priceFrom(price?.typed ?? "")}
            now={editing.price_per_lesson === null ? "" : money(editing.price_per_lesson)}
            suffix={editing.price_per_lesson === null ? "" : " a lesson"}
          >
            <div>
              <label htmlFor="class-new-price" className={LABEL}>New price (S$)</label>
              <input id="class-new-price" inputMode="decimal" placeholder="40" value={price?.typed ?? ""} disabled={price?.saving}
                onChange={(e) => price?.setTyped(e.target.value)} className={FIELD} />
            </div>
          </TermChange>
        )}
        <TermChange
          label="Coach" noun="coach" classId={editing.id} change={coach} show={nameOf} value={coach?.typed || null}
          now={editing.coach_name}
          afterSave="If coach pay was already calculated for these lessons, calculate it again."
        >
          <div>
            <label htmlFor="class-new-coach" className={LABEL}>New coach</label>
            <select id="class-new-coach" value={coach?.typed ?? ""} disabled={coach?.saving} onChange={(e) => coach?.setTyped(e.target.value)} className={FIELD}>
              <option value="">Choose a coach…</option>
              {coaches.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
            </select>
          </div>
        </TermChange>
      </div>
    </fieldset>
  );
}
