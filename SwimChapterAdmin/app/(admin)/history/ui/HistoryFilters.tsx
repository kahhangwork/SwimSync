import { ENTITY_TYPES } from "../constants";
import { entityLabel } from "../domain/historyRows";

type Props = {
  entityFilter: string;
  setEntityFilter: (v: string) => void;
  dateFrom: string;
  setDateFrom: (v: string) => void;
  dateTo: string;
  setDateTo: (v: string) => void;
};

const inputClass =
  "h-9 rounded-control border border-border-strong bg-surface px-2 text-body font-normal text-ink focus:outline-none focus:ring-2 focus:ring-primary";

export function HistoryFilters({
  entityFilter,
  setEntityFilter,
  dateFrom,
  setDateFrom,
  dateTo,
  setDateTo,
}: Props) {
  return (
    <>
        <select
          aria-label="Type"
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value)}
          className={inputClass}
        >
          <option value="All">All types</option>
          {ENTITY_TYPES.map((t) => (
            <option key={t} value={t}>
              {entityLabel(t)}
            </option>
          ))}
        </select>
      <label className="flex items-center gap-2 text-body text-ink-secondary">
        From
        <input
          type="date"
          value={dateFrom}
          max={dateTo || undefined}
          onChange={(e) => setDateFrom(e.target.value)}
          className={inputClass}
        />
      </label>
      <label className="flex items-center gap-2 text-body text-ink-secondary">
        To
        <input
          type="date"
          value={dateTo}
          min={dateFrom || undefined}
          onChange={(e) => setDateTo(e.target.value)}
          className={inputClass}
        />
      </label>
    </>
  );
}
