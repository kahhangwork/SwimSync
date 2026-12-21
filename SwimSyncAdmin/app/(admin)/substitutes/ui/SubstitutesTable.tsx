import { useCallback, useMemo, useState } from "react";
import { TableFilters } from "@/components/TableFilters";
import { ListCount } from "@/components/ListCount";
import { compareValues } from "@/lib/tableSort";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { Tag } from "@/components/ui/Tag";
import { Button } from "@/components/Button";
import { Table, Thead, Th, Tbody, Tr, Td, useTableSort } from "@/components/Table";
import { formatSgDate } from "@/lib/lessonDates";
import type { LessonRoster } from "@/lib/sessionRoster";
import type { ClassRow, Coach } from "../domain/substituteRows";
import type { Picking } from "../domain/useSubstitutes";

type Column = "session_date" | "coach_id";
type Filters = Partial<Record<Column, (string | null)[]>>;

function lessonLabel(lesson: LessonRoster) {
  return formatSgDate(lesson.session_date) + (lesson.off_pattern ? " · Extra" : "");
}

type Props = {
  readOnly?: boolean;
  selected: ClassRow;
  coaches: Coach[];
  lessons: LessonRoster[];
  loading: boolean;
  loadError: string | null;
  busy: boolean;
  picking: Picking;
  pickedCoach: string;
  setPickedCoach: (id: string) => void;
  setPicking: (p: Picking) => void;
  openPicker: (date: string) => void;
  handleAssign: (date: string) => void;
  handleRemove: (rowId: string, what: string) => void;
};

export function SubstitutesTable({
  readOnly,
  selected,
  coaches,
  lessons,
  loading,
  loadError,
  busy,
  picking,
  pickedCoach,
  setPickedCoach,
  setPicking,
  openPicker,
  handleAssign,
  handleRemove,
}: Props) {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Filters>({});
  const sort = useTableSort<LessonRoster>({
    key: "session_date",
    accessors: { coach_id: lesson => lesson.main.name },
  });
  const term = search.trim().toLowerCase();
  const narrowed = !!term || Object.keys(filters).length > 0;
  const matches = useCallback((skip?: Column) => lessons.filter(lesson => {
    const { main, session_date } = lesson;
    if (skip !== "session_date" && filters.session_date?.length && !filters.session_date.includes(session_date)) return false;
    if (skip !== "coach_id" && filters.coach_id?.length && !filters.coach_id.includes(main.coach_id)) return false;
    const status = main.is_cover ? `Covering for ${selected.coach_name}` : main.assigned ? "Assigned" : "class coach";
    const date = term.includes("-") ? session_date : session_date.slice(-2);
    return [date, lessonLabel(lesson), main.name, status].some(text => text.toLowerCase().includes(term));
  }), [filters, lessons, selected.coach_name, term]);
  const visible = sort.apply(matches());
  const eligible = useMemo(() => {
    if (!picking) return [];
    const counts = new Map<string, number>();
    for (const { name } of coaches) counts.set(name, (counts.get(name) ?? 0) + 1);
    return coaches.filter(coach => coach.id !== selected.coach_id).map(({ id, name }) => {
      const first = lessons.find(row => row.main.coach_id === id);
      const label = counts.get(name) === 1 ? name : `${name} · ${first ? lessonLabel(first) : id}`;
      return { id, label };
    }).sort((a, b) => compareValues(a.label, b.label) || a.id.localeCompare(b.id));
  }, [coaches, lessons, picking, selected.coach_id]);
  const choices = useCallback(async (column: Column) => {
    const names = new Map(lessons.map(({ main }) => [main.coach_id, main.name]));
    const rows = matches(column);
    if (column === "session_date") {
      return rows.map(row => ({ value: row.session_date, label: lessonLabel(row) }));
    }
    return [...new Set(rows.map(row => row.main.coach_id))].map(value => {
      const name = names.get(value)!;
      const duplicate = [...names.values()].filter(label => label === name).length > 1;
      const first = lessons.find(lesson => lesson.main.coach_id === value)!;
      return { value, label: duplicate ? `${name} · ${lessonLabel(first)}` : name };
    }).sort((a, b) => compareValues(a.label, b.label));
  }, [matches, lessons]);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <input aria-label="Search lessons" placeholder="Search lessons..." value={search}
          onChange={event => setSearch(event.target.value)}
          className="w-72 max-w-full rounded-control border border-border-strong bg-surface px-4 py-2.5 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary" />
        <TableFilters<Column>
          columns={[{ key: "session_date", label: "Lesson" }, { key: "coach_id", label: "Teaching" }]}
          filters={filters} loadChoices={choices} onChange={setFilters} narrowed={narrowed}
          onClear={() => { setSearch(""); setFilters({}); }}
        />
        {!loading && !loadError && (
          <ListCount noun="lessons" total={lessons.length} shown={visible.length} narrowed={narrowed} />
        )}
      </div>
      {picking && narrowed && !loading && !loadError && !visible.some(row => row.session_date === picking.date) && (
        <p role="status" className="mb-3 text-body text-ink-secondary">
          Your selection for {formatSgDate(picking.date)} is hidden. Clear all filters to continue editing.
        </p>
      )}
      <Table>
        <Thead>
          <Th sort={sort} sortKey="session_date">Lesson</Th>
          <Th sort={sort} sortKey="coach_id">Teaching</Th>
          {!readOnly && <Th>Actions</Th>}
        </Thead>
        <Tbody>
          {loading ? (
            <Tr>
              <Td className="py-8 text-center text-ink-muted" colSpan={readOnly ? 2 : 3}>
                Loading…
              </Td>
            </Tr>
          ) : visible.length === 0 ? (
            <Tr>
              <Td className="py-8 text-center text-ink-muted" colSpan={readOnly ? 2 : 3}>
                {loadError
                  ? "Could not load the lessons — see the error above."
                  : narrowed ? "No matching lessons." : "This class has no lessons in that month."}
              </Td>
            </Tr>
          ) : (
            visible.map((lesson) => {
              const pickingHere = picking?.date === lesson.session_date;

              return (
                <Tr key={lesson.session_date}>
                  <Td className="font-medium text-ink">
                    {formatSgDate(lesson.session_date)}
                    {lesson.off_pattern && (
                      <Tag tone="neutral" className="ml-1.5">
                        Extra
                      </Tag>
                    )}
                  </Td>

                  <Td>
                    <span className="text-ink">{lesson.main.name}</span>
                    {lesson.main.is_cover ? (
                      <Tag tone="info" className="ml-1.5">
                        Covering for {selected.coach_name}
                      </Tag>
                    ) : lesson.main.assigned ? (
                      <Tag tone="neutral" className="ml-1.5">
                        Assigned
                      </Tag>
                    ) : (
                      <span className="ml-1.5 text-ink-muted">
                        class coach
                      </span>
                    )}
                  </Td>

                  {!readOnly && <Td>
                    {pickingHere ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={pickedCoach}
                          onChange={(e) => setPickedCoach(e.target.value)}
                          className="rounded-control border border-border-strong px-2 py-1 text-body"
                        >
                          <option value="">Who taught it?</option>
                          {eligible.map(c => (
                            <option key={c.id} value={c.id}>{c.label}</option>
                          ))}
                        </select>
                        <Button
                          size="sm"
                          disabled={busy}
                          onClick={() => handleAssign(lesson.session_date)}
                        >
                          Save
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setPicking(null)}
                        >
                          Cancel
                        </Button>
                        <p className="w-full text-ink-muted">
                          The class&apos;s regular coach is not paid for this lesson.
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => openPicker(lesson.session_date)}
                          className="text-body font-medium text-primary underline disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {lesson.main.assigned ? "Change" : "Assign a substitute"}
                        </button>
                        {lesson.main.assigned && lesson.main.row_id && (
                          <RowMenu>
                            <RowMenuItem
                              destructive
                              disabled={busy}
                              onClick={() => handleRemove(
                                lesson.main.row_id!,
                                `${formatSgDate(lesson.session_date)} is back with ${selected.coach_name}.`
                              )}
                            >
                              Clear
                            </RowMenuItem>
                          </RowMenu>
                        )}
                      </div>
                    )}
                  </Td>}
                </Tr>
              );
            })
          )}
        </Tbody>
      </Table>
    </>
  );
}
