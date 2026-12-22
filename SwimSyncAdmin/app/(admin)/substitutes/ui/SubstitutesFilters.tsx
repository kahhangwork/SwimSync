import { ClassOptions, IdenticalClassesNotice } from "@/components/ClassOptions";
import type { ClassChoice } from "@/lib/classChoices";

const inputClass =
  "rounded-control border border-border-strong bg-surface px-3 py-2.5 text-body focus:outline-none focus:ring-2 focus:ring-primary";

type Props = {
  choices: ClassChoice[];
  classId: string;
  month: string;
  onClass: (id: string) => void;
  onMonth: (m: string) => void;
};

export function SubstitutesFilters({ choices, classId, month, onClass, onMonth }: Props) {
  return (
    <div className="mb-4 flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-label font-medium text-ink-muted">
        Class
        <select value={classId} onChange={(e) => onClass(e.target.value)} className={inputClass}>
          <option value="">All classes: covered lessons</option>
          <ClassOptions choices={choices} />
        </select>
      </label>
      <label className="flex flex-col gap-1 text-label font-medium text-ink-muted">
        Month
        <input type="month" value={month} onChange={(e) => onMonth(e.target.value)} className={inputClass} />
      </label>
      <IdenticalClassesNotice choices={choices} />
    </div>
  );
}
