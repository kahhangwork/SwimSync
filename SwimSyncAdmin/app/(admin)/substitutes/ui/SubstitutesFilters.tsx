import { ClassOptions, IdenticalClassesNotice } from "@/components/ClassOptions";
import type { ClassChoice } from "@/lib/classChoices";

const inputClass =
  "h-9 max-w-[13rem] rounded-control border border-border-strong bg-surface px-2 text-body font-normal text-ink focus:outline-none focus:ring-2 focus:ring-primary";

type Props = {
  choices: ClassChoice[];
  classId: string;
  month: string;
  onClass: (id: string) => void;
  onMonth: (m: string) => void;
};

export function SubstitutesFilters({ choices, classId, month, onClass, onMonth }: Props) {
  return (
    <>
        <select aria-label="Class" value={classId} onChange={(e) => onClass(e.target.value)} className={inputClass}>
          <option value="">All classes: covered lessons</option>
          <ClassOptions choices={choices} />
        </select>
        <input type="month" aria-label="Month" value={month} onChange={(e) => onMonth(e.target.value)} className={inputClass} />
      <IdenticalClassesNotice choices={choices} />
    </>
  );
}
