import { ListCount } from "@/components/ListCount";
import { narrowsScope, SCOPE_NOUN, studentScope, type StudentTotals } from "../domain/studentScope";

export function StudentCount(p: {
  totals: StudentTotals | null;
  shown: number;
  columnFilters?: boolean;
  failed: boolean;
  filters: { statusFilter: string; search: string; lowOnly: boolean; unclaimedOnly: boolean; missedOnly: boolean };
}) {
  const scope = studentScope(p.filters.statusFilter);
  return (
    <ListCount
      className="mb-2"
      noun={SCOPE_NOUN[scope]}
      total={p.failed ? undefined : p.totals?.[scope]}
      shown={p.shown}
      narrowed={p.columnFilters || narrowsScope(p.filters)}
    />
  );
}
