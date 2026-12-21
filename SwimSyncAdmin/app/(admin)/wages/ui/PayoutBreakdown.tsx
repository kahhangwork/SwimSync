import { formatSgDate } from "@/lib/lessonDates";
import { Th } from "@/components/Table";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { useLocalTable, type LocalColumn } from "@/components/useLocalTable";
import type { LessonLine } from "../domain/payoutItems";
import { Tag } from "@/components/ui/Tag";
import { LINE_LABELS, LINE_TONES } from "../constants";
import { lineDetail, money } from "../domain/wageRows";
import type { PayoutRow } from "../types";

const identity = (line: LessonLine) => JSON.stringify([line.class_title, line.lesson_session_id]);
const columns: LocalColumn<LessonLine, "date" | "class" | "detail" | "amount">[] = [
  { key: "date", label: "Date", text: line => formatSgDate(line.session_date), value: line => line.session_date,
    sort: line => line.session_date, search: (line, term) => line.session_date.includes(term) || formatSgDate(line.session_date).toLowerCase().includes(term) },
  { key: "class", label: "Class", text: line => [line.class_title, LINE_LABELS[line.kind]].filter(Boolean).join(" · ") },
  { key: "detail", label: "Detail", text: line => lineDetail(line) || null },
  { key: "amount", label: "Amount", text: line => money(line.amount), sort: line => line.amount },
];

export function PayoutBreakdown({ p }: { p: PayoutRow }) {
  const table = useLocalTable(p.lines, columns, identity, { key: "date", dir: "asc" });
  return p.lines.length === 0 ? (
    <p className="py-2 text-body text-ink-muted">
      This payout has no lesson lines.
    </p>
  ) : (
    <div className="py-1">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <input aria-label="Search payout lines" placeholder="Search payout lines" value={table.search}
          onChange={e => table.onSearch(e.target.value)}
          className="h-9 rounded-control border border-border-strong bg-surface px-3 text-body" />
        <TableFilters {...table.filterProps} />
        {table.narrowed && <span className="text-label text-ink-muted">Filters only change the lines shown. Payment covers the whole payout.</span>}
      </div>
      <table className="w-full text-body">
        <thead>
          <tr>{columns.map(c => (
            <Th key={c.key} sort={table.sort} sortKey={c.key} firstDir={c.key === "amount" ? "desc" : "asc"}
              className={c.key === "amount" ? "px-0 text-right" : "px-0 pr-4"}>{c.label}</Th>
          ))}</tr>
        </thead>
        <tbody>
          {!table.total && <tr><td colSpan={4}>No matching lines.</td></tr>}
          {table.visible.map((line) => (
            <tr
              key={line.lesson_session_id}
              className="border-b border-border last:border-0"
            >
              <td className="py-1.5 pr-4 text-ink-secondary whitespace-nowrap">
                {formatSgDate(line.session_date)}
              </td>
              <td className="py-1.5 pr-4 text-ink">
                {line.class_title}
                {LINE_LABELS[line.kind] && (
                  <Tag tone={LINE_TONES[line.kind]} className="ml-1.5">
                    {LINE_LABELS[line.kind]}
                  </Tag>
                )}
              </td>
              <td className="py-1.5 pr-4 text-ink-secondary whitespace-nowrap">
                {lineDetail(line)}
              </td>
              <td
                className="py-1.5 text-right font-medium tabular-nums whitespace-nowrap text-ink"
              >
                {money(line.amount)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <TablePager {...table.pager} />
    </div>
  );
}
