import { Button } from "@/components/Button";
import { ListCount } from "@/components/ListCount";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { TablePager } from "@/components/TablePager";
import { ClassName } from "@/components/ui/ClassName";
import { EmptyState } from "@/components/ui/EmptyState";
import { Person } from "@/components/ui/Person";
import { Tag } from "@/components/ui/Tag";
import { SearchBox, Toolbar } from "@/components/ui/Toolbar";
import { dayMatches, longDay } from "@/lib/longDay";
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
    search: (l, term) => dayMatches(l.session_date, term) || (term.includes("-") && l.session_date.includes(term)),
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
    return <div className="w-full"><EmptyState title="No covered lessons in this month." action={assign} /></div>;
  }

  return (
    <>
      <Toolbar end={assign} className="contents">
        <SearchBox label="Search covered lessons" className="w-48" value={table.search} onChange={table.onSearch} />
        {!loading && !loadError && (
          <ListCount noun="covered lessons" total={lessons.length} shown={table.total} narrowed={table.narrowed} />
        )}
      </Toolbar>
      <div className="w-full">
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
                <Td>{longDay(lesson.session_date)}</Td>
                <Td>{lesson.class_coach}</Td>
                <Td><Person name={lesson.coach} /></Td>
                {!readOnly && <Td>
                  <Button size="sm" variant="outline" disabled={busy || !canChange(lesson)} onClick={() => onChange(lesson)}>
                    Change
                  </Button>
                </Td>}
              </Tr>
            ))
          )}
        </Tbody>
      </Table>
      <TablePager {...table.pager} />
      </div>
    </>
  );
}
