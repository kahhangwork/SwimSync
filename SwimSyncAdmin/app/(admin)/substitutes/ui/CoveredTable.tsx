import { Button } from "@/components/Button";
import { ListCount } from "@/components/ListCount";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { TablePager } from "@/components/TablePager";
import { ClassName } from "@/components/ui/ClassName";
import { EmptyState } from "@/components/ui/EmptyState";
import { Person } from "@/components/ui/Person";
import { Tag } from "@/components/ui/Tag";
import { useLocalTable, type LocalColumn } from "@/components/useLocalTable";
import { formatSgDate } from "@/lib/lessonDates";
import type { CoveredLesson } from "../domain/coveredLessons";

type Column = "class_title" | "session_date" | "class_coach" | "coach";
const identity = (l: CoveredLesson) => l.id;
const columns: LocalColumn<CoveredLesson, Column>[] = [
  {
    key: "class_title", label: "Lesson", text: l => l.class_title,
    search: (l, term) => `${l.class_title}${l.off_pattern ? " · Extra" : ""}`.toLowerCase().includes(term),
  },
  {
    key: "session_date", label: "Date", text: l => formatSgDate(l.session_date), sort: l => l.session_date,
    search: (l, term) => [formatSgDate(l.session_date).toLowerCase(), term.includes("-") ? l.session_date : ""].some(t => t.includes(term)),
  },
  { key: "class_coach", label: "Class coach", text: l => l.class_coach },
  { key: "coach", label: "Teaching", text: l => l.coach },
];

type Props = {
  readOnly?: boolean;
  lessons: CoveredLesson[];
  loading: boolean;
  loadError: string | null;
  busy: boolean;
  onAssign: (() => void) | null;
  canChange: (lesson: CoveredLesson) => boolean;
  onChange: (lesson: CoveredLesson) => void;
};

export function CoveredTable({ readOnly, lessons, loading, loadError, busy, onAssign, canChange, onChange }: Props) {
  const table = useLocalTable(lessons, columns, identity, { key: "session_date", dir: "asc" });
  const assign = !readOnly && onAssign && <Button onClick={onAssign}>Assign a substitute</Button>;

  if (!loading && !loadError && !table.narrowed && lessons.length === 0) {
    return <EmptyState title="No covered lessons in this month." action={assign} />;
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <input aria-label="Search covered lessons" placeholder="Search covered lessons..." value={table.search}
          onChange={event => table.onSearch(event.target.value)}
          className="w-72 max-w-full rounded-control border border-border-strong bg-surface px-4 py-2.5 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary" />
        {!loading && !loadError && (
          <ListCount noun="covered lessons" total={lessons.length} shown={table.total} narrowed={table.narrowed} />
        )}
        {assign && <div className="ml-auto">{assign}</div>}
      </div>
      <Table>
        <Thead>
          <Th sort={table.sort} sortKey="class_title">Lesson</Th>
          <Th sort={table.sort} sortKey="session_date">Date</Th>
          <Th sort={table.sort} sortKey="class_coach">Class coach</Th>
          <Th sort={table.sort} sortKey="coach">Teaching</Th>
          {!readOnly && <Th>Actions</Th>}
        </Thead>
        <Tbody>
          {loading || loadError || table.total === 0 ? (
            <Tr>
              <Td className="py-8 text-center text-ink-muted" colSpan={readOnly ? 4 : 5}>
                {loadError
                  ? "Could not load the lessons — see the error above."
                  : loading ? "Loading…" : "No matching lessons."}
              </Td>
            </Tr>
          ) : (
            table.visible.map(lesson => (
              <Tr key={lesson.id}>
                <Td className="font-medium text-ink">
                  <ClassName title={lesson.class_title} colour={lesson.class_colour} />
                  {lesson.off_pattern && (
                    <Tag tone="neutral" className="ml-1.5">
                      Extra
                    </Tag>
                  )}
                </Td>
                <Td>{formatSgDate(lesson.session_date)}</Td>
                <Td>{lesson.class_coach}</Td>
                <Td><Person name={lesson.coach} /></Td>
                {!readOnly && <Td>
                  <button
                    type="button"
                    disabled={busy || !canChange(lesson)}
                    onClick={() => onChange(lesson)}
                    className="text-body font-medium text-primary underline disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Change
                  </button>
                </Td>}
              </Tr>
            ))
          )}
        </Tbody>
      </Table>
      <TablePager {...table.pager} />
    </>
  );
}
