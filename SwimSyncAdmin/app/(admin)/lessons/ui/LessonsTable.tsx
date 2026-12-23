import Link from "next/link";
import { Table, Tbody, Td, Th, Thead, Tr, type TableSort } from "@/components/Table";
import { ClassName } from "@/components/ui/ClassName";
import { Meter } from "@/components/ui/Meter";
import { Tag } from "@/components/ui/Tag";
import { isFull, type CalendarLesson } from "@/lib/calendarLessons";
import { formatSgDate } from "@/lib/lessonDates";
import { cn, formatTime } from "@/lib/utils";
import { COUNTS_MARKS, needsMarking, progressTag } from "../constants";

const when = (l: CalendarLesson, today: string) => {
  const year = l.date.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric";
  return `${formatSgDate(l.date, { weekday: "short" })} ${formatSgDate(l.date, { day: "numeric", month: "short", year })}, ${formatTime(l.start)}`;
};

const places = (l: CalendarLesson) =>
  `${l.guests > 0 ? `${l.enrolled}+${l.guests}` : l.enrolled}${l.capacity === null ? "" : ` of ${l.capacity}`}`;

export const lessonSort = {
  title: (l: CalendarLesson) => l.title,
  when: (l: CalendarLesson) => `${l.date} ${l.start}`,
  coach: (l: CalendarLesson) => l.mainCoach.name,
  location: (l: CalendarLesson) => l.location,
  students: (l: CalendarLesson) => l.enrolled + l.guests,
  marked: (l: CalendarLesson) => (l.students.length ? l.marked / l.students.length : null),
};

type Props = { lessons: CalendarLesson[]; sort: TableSort<CalendarLesson>; today: string; markFrom: string | null };

export function LessonsTable({ lessons, sort, today, markFrom }: Props) {
  return (
    <Table>
      <Thead>
        <Th sort={sort} sortKey="title">Lesson</Th>
        <Th sort={sort} sortKey="when">When</Th>
        <Th sort={sort} sortKey="coach">Coach</Th>
        <Th sort={sort} sortKey="location">Location</Th>
        <Th sort={sort} sortKey="students" firstDir="desc">Students</Th>
        <Th sort={sort} sortKey="marked">Marked</Th>
        <Th>Status</Th>
        <Th>{""}</Th>
      </Thead>
      <Tbody>
        {sort.apply(lessons).map((l) => {
          const tag = progressTag(l.progress, l.date, today);
          const mark = markFrom !== null && l.date >= markFrom && needsMarking(l.progress);
          return (
            <Tr key={l.key} data-testid="lesson-row">
              <Td className="font-medium text-ink">
                <ClassName title={l.title} colour={l.colourKey} />
                {l.offPattern && <Tag tone="neutral" className="ml-2">Extra</Tag>}
              </Td>
              <Td className="tabular-nums">
                {when(l, today)}
                {l.date === today && <Tag tone="info" className="ml-2">Today</Tag>}
              </Td>
              <Td>
                {l.mainCoach.name}
                {l.mainCoach.isCover && <span className="ml-1 font-semibold text-status-info-text">(Sub)</span>}
              </Td>
              <Td>{l.location}</Td>
              <Td className={cn("tabular-nums", isFull(l.enrolled, l.guests, l.capacity) && "font-semibold text-status-warning-text")}>
                {places(l)}
              </Td>
              <Td className="tabular-nums">
                {COUNTS_MARKS.includes(l.progress) ? <Meter value={l.marked} max={l.students.length} /> : "—"}
              </Td>
              <Td><Tag tone={tag.tone}>{tag.text}</Tag></Td>
              <Td className="text-right">
                <Link
                  href={`/lessons/${l.classId}/${l.date}`}
                  aria-label={`${mark ? "Mark" : "Open"} ${l.title}, ${when(l, today)}`}
                  className="inline-flex h-[1.875rem] items-center rounded-control border border-border-strong bg-surface px-3 text-body font-semibold text-ink hover:bg-ground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {mark ? "Mark" : "Open"}
                </Link>
              </Td>
            </Tr>
          );
        })}
      </Tbody>
    </Table>
  );
}
