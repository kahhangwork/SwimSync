import { useMemo } from "react";
import { formatSgDate } from "@/lib/lessonDates";
import { dayMatches } from "@/lib/longDay";
import { useLocalTable, type LocalColumn } from "./useLocalTable";

type Booking = {
  id: string;
  student_id: string;
  student_name: string;
  class_id: string;
  class_title: string;
  class_colour: string | null | undefined;
  session_date: string;
  marked: boolean;
};
type Column = "student_name" | "class_title" | "session_date" | "marked";

const identity = (b: Booking) => b.id;
const studentId = (b: Booking) => b.student_id || b.id;
const classId = (b: Booking) => b.class_id || b.id;
const status = (b: Booking) => b.marked ? "Marked" : "Booked";

function labels(rows: Booking[], name: keyof Pick<Booking, "student_name" | "class_title">, key: (b: Booking) => string) {
  const ids = new Map<string, Set<string>>();
  for (const row of rows) {
    const set = ids.get(row[name]) ?? new Set<string>();
    set.add(key(row));
    ids.set(row[name], set);
  }
  return (row: Booking) => ids.get(row[name])?.size === 1 ? row[name] : row[name] + " · " + key(row);
}

export function classLabels(rows: Booking[]) {
  const withDay = rows.map((b) => ({ ...b, class_title: `${b.class_title} · ${formatSgDate(b.session_date, { weekday: "short" })}` }));
  const byId = labels(rows, "class_title", classId);
  const byDay = labels(withDay, "class_title", classId);
  const days = new Map<string, Set<string>>();
  withDay.forEach((b) => days.set(classId(b), (days.get(classId(b)) ?? new Set<string>()).add(b.class_title)));
  const taken = new Set(rows.map((b) => b.class_title));
  const names = new Map(rows.map((b, i) => {
    const plain = byId(b) === b.class_title;
    const dayTells = byDay(withDay[i]) === withDay[i].class_title && days.get(classId(b))!.size === 1 && !taken.has(withDay[i].class_title);
    return [b.id, !plain && dayTells ? withDay[i].class_title : byId(b)];
  }));
  return (b: Booking) => names.get(b.id) ?? b.class_title;
}

export function useUpcomingTable(rows: Booking[], classLabel: string) {
  const child = useMemo(() => labels(rows, "student_name", studentId), [rows]);
  const lesson = useMemo(() => classLabels(rows), [rows]);
  const columns = useMemo<LocalColumn<Booking, Column>[]>(() => [
    { key: "student_name", label: "Child", text: child, value: studentId, sort: b => b.student_name },
    { key: "class_title", label: classLabel, text: lesson, value: classId, sort: b => b.class_title },
    { key: "session_date", label: "Date", value: b => b.session_date, sort: b => b.session_date,
      text: b => formatSgDate(b.session_date, { day: "numeric", month: "short", year: "numeric" }),
      search: (b, term) => b.session_date.includes(term) || dayMatches(b.session_date, term) },
    { key: "marked", label: "Status", text: status },
  ], [child, lesson, classLabel]);
  const table = useLocalTable(rows, columns, identity, { key: "session_date", dir: "asc" });
  return { ...table, child, lesson, status };
}
