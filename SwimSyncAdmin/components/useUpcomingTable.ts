import { useMemo } from "react";
import { formatSgDate } from "@/lib/lessonDates";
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
const status = (b: Booking) => b.marked ? "Marked" : "Awaiting the lesson";

function labels(rows: Booking[], name: keyof Pick<Booking, "student_name" | "class_title">, key: (b: Booking) => string) {
  const ids = new Map<string, Set<string>>();
  for (const row of rows) {
    const set = ids.get(row[name]) ?? new Set<string>();
    set.add(key(row));
    ids.set(row[name], set);
  }
  return (row: Booking) => ids.get(row[name])?.size === 1 ? row[name] : row[name] + " · " + key(row);
}

export function useUpcomingTable(rows: Booking[], classLabel: string) {
  const child = useMemo(() => labels(rows, "student_name", studentId), [rows]);
  const lesson = useMemo(() => labels(rows, "class_title", classId), [rows]);
  const columns = useMemo<LocalColumn<Booking, Column>[]>(() => [
    { key: "student_name", label: "Child", text: child, value: studentId, sort: b => b.student_name },
    { key: "class_title", label: classLabel, text: lesson, value: classId, sort: b => b.class_title },
    { key: "session_date", label: "Date", value: b => b.session_date, sort: b => b.session_date,
      text: b => formatSgDate(b.session_date, { day: "numeric", month: "short", year: "numeric" }),
      search: (b, term) => b.session_date.includes(term) || formatSgDate(b.session_date).toLowerCase().includes(term) },
    { key: "marked", label: "Status", text: status },
  ], [child, lesson, classLabel]);
  const table = useLocalTable(rows, columns, identity, { key: "session_date", dir: "asc" });
  return { ...table, child, lesson, status };
}
