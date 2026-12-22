import { childLabels } from "@/lib/childLabels";
import { expectedLessonDates } from "@/lib/lessonDates";
import type { Booking, Category, ClassRow } from "../types";
import type {
  AttendanceSelectRow,
  CategorySelectRow,
  StudentSelectRow,
  TrialBookingRow,
  TrialRateRow,
} from "../dao/trials.repo";

export function toCategories(cats: CategorySelectRow[] | null, rates: TrialRateRow[] | null, today: string): Category[] {
  const current = new Map<string, number>();
  for (const r of rates ?? []) {
    const cid = r.category_id as string;
    if (current.has(cid)) continue;
    if (String(r.effective_from) <= today) current.set(cid, Number(r.rate));
  }
  return (cats ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    rate: current.get(c.id) ?? null,
  }));
}

export function toBookings(books: TrialBookingRow[] | null, att: AttendanceSelectRow[] | null): Booking[] {
  const markedKeys = new Set(
    (att ?? []).map(
      (a) => `${a.student_id}:${a.lesson_sessions?.session_date}`
    )
  );

  return (books ?? []).map((b) => ({
    id: b.id,
    session_date: b.session_date,
    student_id: b.student_id ?? "",
    student_name: b.students?.full_name ?? "—",
    date_of_birth: b.students?.date_of_birth,
    class_id: b.class_id ?? "",
    class_title: b.classes?.title ?? "—",
    class_colour: b.classes?.colour,
    marked: markedKeys.has(`${b.student_id}:${b.session_date}`),
  }));
}

export function toEligible(kids: StudentSelectRow[] | null): { id: string; full_name: string }[] {
  const names = childLabels(kids ?? []);
  return (kids ?? [])
    .filter(
      (k) =>
        k.is_active &&
        !(k.student_class_enrolments ?? []).some((e) => e.is_active)
    )
    .map((k) => ({ id: k.id, full_name: names.get(k.id) ?? k.full_name }));
}

export function datesForClass(classes: ClassRow[], classId: string, today: string): string[] {
  const c = classes.find((x) => x.id === classId);
  if (!c) return [];
  const shift = (days: number): string => {
    const [y, m, d] = today.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1, d + days));
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
  };
  return expectedLessonDates(c.day_of_week, shift(-21), shift(70));
}
