import { InfoTip } from "@/components/ui/InfoTip";
import { Button } from "@/components/Button";
import { ClassName } from "@/components/ui/ClassName";
import { EmptyState } from "@/components/ui/EmptyState";
import { Meter } from "@/components/ui/Meter";
import { Tag } from "@/components/ui/Tag";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { RotateCcw } from "lucide-react";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { toSgDate, formatSgDate } from "@/lib/lessonDates";
import { formatTime } from "@/lib/utils";
import { formatStudentCount, describeStudentCount } from "../domain/classRoster";
import { capitalize } from "../domain/classRows";
import type { ClassRow } from "../types";
import { TablePager } from "@/components/TablePager";
import type { useClassList } from "../domain/useClassList";

type Model = ReturnType<typeof useClassList>;

export function hasNoClasses({ list }: Model) {
  const { page, pending, error, query } = list;
  return !pending && !error && !!page?.summary && page.summary.active + page.summary.retired === 0 &&
    !query.search.trim() && Object.keys(query.filters).length === 0;
}

export function ClassTable({
  model,
  seesPrice,
  firstAction,
  restoringId,
  onSeeStudents,
  onEdit,
  onExtra,
  onCancel,
  onRetire,
  onRestore,
}: {
  model: Model;
  seesPrice: boolean;
  firstAction?: React.ReactNode;
  restoringId: string | null;
  onSeeStudents: (cls: ClassRow) => void;
  onEdit: (cls: ClassRow) => void;
  onExtra: (cls: ClassRow) => void;
  onCancel: (cls: ClassRow) => void;
  onRetire: (cls: ClassRow) => void;
  onRestore: (cls: ClassRow) => void;
}) {
  const { list, classes } = model;
  const { sort, pending, error } = list;
  if (error) {
    return (
      <div role="alert" className="text-body text-status-danger-text">
        Could not load classes. <Button variant="ghost" onClick={model.load}>Retry</Button>
      </div>
    );
  }

  if (hasNoClasses(model)) return <EmptyState title="No classes found." action={firstAction} />;

  return (
    <>
      <Table>
        <Thead>
          <Th sort={sort} sortKey="title">Class Name</Th>
          <Th sort={sort} sortKey="coach_name">Coach</Th>
          <Th sort={sort} sortKey="day_of_week">Day</Th>
          <Th sort={sort} sortKey="start_time">Time</Th>
          <Th sort={sort} sortKey="location_name">Location</Th>
          {seesPrice && <Th sort={sort} sortKey="price_per_lesson" firstDir="desc" className="text-right">Rate</Th>}
          <Th sort={sort} sortKey="student_count" firstDir="desc">Students</Th>
          <Th>Actions<InfoTip about="class actions" text="Add an extra lesson outside the usual schedule, or cancel an upcoming lesson so parents see it crossed out. Retiring stops future lessons. Past lessons still bill. Restore returns the class to the schedule." /></Th>
        </Thead>
        <Tbody>
          {pending ? (
            <Tr>
              <Td className="text-center text-ink-muted py-8" colSpan={seesPrice ? 8 : 7}>
                Loading…
              </Td>
            </Tr>
          ) : classes.length === 0 ? (
            <Tr>
              <Td className="text-center text-ink-muted py-8" colSpan={seesPrice ? 8 : 7}>
                No classes found.
              </Td>
            </Tr>
          ) : (
            classes.map((cls) => {
              const places = cls.capacity ?? cls.category_default_capacity;
              return (
              <Tr key={cls.id}>
                <Td className="font-medium text-ink">
                  <ClassName title={cls.title} colour={cls.colour} />
                  {!cls.is_active && (
                    <Tag
                      tone="neutral"
                      className="ml-2 align-middle"
                      title={
                        cls.deactivated_at
                          ? `Retired on ${formatSgDate(toSgDate(cls.deactivated_at), {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}`
                          : "Retired before SwimChapter recorded retirement dates"
                      }
                    >
                      Retired
                    </Tag>
                  )}
                </Td>
                <Td>{cls.coach_name}</Td>
                <Td>{capitalize(cls.day_of_week)}</Td>
                <Td>
                  {formatTime(cls.start_time)} – {formatTime(cls.end_time)}
                </Td>
                <Td>{cls.location_name}</Td>
                {seesPrice && (
                  <Td className="text-right font-medium tabular-nums text-ink">
                    {cls.price_per_lesson === null ? "—" : `S$${cls.price_per_lesson.toFixed(2)}`}
                  </Td>
                )}
                <Td>
                  <Meter
                    value={cls.student_count}
                    max={places}
                    label={
                      <>
                        <button
                          onClick={() => onSeeStudents(cls)}
                          title={describeStudentCount(
                            cls.student_count,
                            cls.trial_count
                          )}
                          className="inline-flex items-center justify-center rounded-tag px-1.5 py-0.5 text-body font-semibold tabular-nums text-primary underline-offset-2 hover:underline"
                        >
                          {formatStudentCount(
                            cls.student_count,
                            cls.trial_count
                          )}
                        </button>
                        {places != null && (
                          <span
                            className="ml-1 text-ink-muted"
                            title={
                              cls.capacity != null
                                ? "Maximum students for this class"
                                : "Maximum students (category default)"
                            }
                          >
                            of {places}
                          </span>
                        )}
                      </>
                    }
                  />
                </Td>
                <Td>
                  <div className="flex items-center gap-1.5">
                    {cls.is_active ? (
                      <Button size="sm" variant="outline" onClick={() => onSeeStudents(cls)} className="whitespace-nowrap">
                        See students
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onRestore(cls)}
                        className="whitespace-nowrap"
                      >
                        <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                        {restoringId === cls.id ? "Restoring…" : "Restore"}
                      </Button>
                    )}
                    <RowMenu>
                      {!cls.is_active && (
                        <RowMenuItem onClick={() => onSeeStudents(cls)}>See students</RowMenuItem>
                      )}
                      <RowMenuItem onClick={() => onEdit(cls)}>Edit</RowMenuItem>
                      {cls.is_active && (
                        <RowMenuItem
                          onClick={() => onExtra(cls)}
                        >
                          Extra lesson
                        </RowMenuItem>
                      )}
                      {cls.is_active && (
                        <RowMenuItem
                          onClick={() => onCancel(cls)}
                          data-testid="cancel-lesson-entry"
                        >
                          Cancel a lesson
                        </RowMenuItem>
                      )}
                      {cls.is_active && (
                        <RowMenuItem
                          destructive
                          onClick={() => onRetire(cls)}
                        >
                          Retire
                        </RowMenuItem>
                      )}
                    </RowMenu>
                  </div>
                </Td>
              </Tr>
              );
            })
          )}
        </Tbody>
      </Table>
      <TablePager offset={list.query.offset} limit={list.query.limit} total={list.total}
        pending={pending} disabled={pending} onOffset={list.setOffset} />
    </>
  );
}
