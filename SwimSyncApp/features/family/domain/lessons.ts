import { dayOfWeekOf, expectedLessonDates, toSgDate, type DayOfWeek } from "@/lib/lessonDates";
import { addDays } from "@/lib/scheduleWeek";
import { toMinutes } from "@/lib/timeOfDay";
import { WEEKS_AHEAD, WEEKS_BACK } from "../constants";
import type { ClassInfo, Cost, Lesson, Pack, PastLesson } from "../types";
import type { ClassRow, HolidayRow, MakeupRow, NoticeRow, PastRow, SessionRow, StudentRow, TrialRow } from "../dao/family.repo";
import { coachTitle } from "./format";

export const lastDay = (today: string) => addDays(today, WEEKS_AHEAD * 7);
export const firstDay = (today: string) => addDays(today, -WEEKS_BACK * 7);

export type Prices = ReadonlyMap<string, number>;

export function classOf(row: ClassRow, prices: Prices): ClassInfo {
  return {
    id: row.id,
    title: row.title,
    schoolId: row.tenant_id,
    day: row.day_of_week as DayOfWeek,
    start: row.start_time,
    end: row.end_time,
    price: prices.get(row.id) ?? 0,
    colour: row.colour,
    categoryId: row.category_id,
    place: row.locations?.name ?? null,
    address: row.locations?.address?.trim() || null,
    placeNote: row.locations?.notes ?? null,
    coach: coachTitle(row.coaches?.profiles?.full_name),
  };
}

const WEEK: DayOfWeek[] = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

export function classesOf(student: StudentRow, prices: Prices): ClassInfo[] {
  return student.student_class_enrolments
    .flatMap((e) => (e.is_active && e.classes ? [classOf(e.classes, prices)] : []))
    .sort((a, b) => WEEK.indexOf(a.day) - WEEK.indexOf(b.day) || a.start.localeCompare(b.start));
}

export const hasHadLessonDay = (student: StudentRow, today: string) =>
  student.student_class_enrolments.some(
    (e) => e.is_active && e.classes && expectedLessonDates(e.classes.day_of_week as DayOfWeek, toSgDate(e.enrolled_at), today).length > 0
  );

export function unmarkedLessons(input: {
  students: StudentRow[];
  names: Map<string, string>;
  prices: Prices;
  trials: TrialRow[];
  makeups: MakeupRow[];
  holidays: HolidayRow[];
  sessions: SessionRow[];
  notices: NoticeRow[];
  marked: ReadonlySet<string>;
  from: string;
  today: string;
  nowMins: number;
}): Lesson[] {
  const { students, names, prices, trials, makeups, holidays, sessions, notices, marked, today, nowMins } = input;
  const begin = input.from;
  const end = lastDay(today);
  const closed = new Set(holidays.map((h) => `${h.tenant_id}:${h.holiday_date}`));
  const sessionAt = new Map(sessions.map((s) => [`${s.class_id}:${s.session_date}`, s]));
  const noticeAt = new Map(notices.map((n) => [`${n.student_id}:${n.class_id}:${n.session_date}`, n]));
  const out = new Map<string, Lesson>();
  const inClass = new Set(students.filter((s) => s.student_class_enrolments.some((e) => e.is_active && e.classes)).map((s) => s.id));

  const add = (childId: string, cls: ClassInfo, date: string, kind: Lesson["kind"], price: number | null = cls.price) => {
    const key = `${childId}:${cls.id}:${date}`;
    if (out.has(key) || marked.has(key) || date < begin || (date > end && inClass.has(childId))) return;
    const session = sessionAt.get(`${cls.id}:${date}`);
    const start = session?.start_time ?? cls.start;
    const finish = session?.end_time ?? cls.end;
    const notice = noticeAt.get(key);
    out.set(key, {
      key,
      childId,
      child: names.get(childId) ?? "Your child",
      cls,
      date,
      start,
      end: finish,
      kind,
      cancelled: Boolean(session?.cancelled_at),
      reason: session?.cancellation_reason ?? null,
      notice: notice ? { id: notice.id, bySchool: notice.source === "school" } : null,
      started: date === today && toMinutes(start) <= nowMins,
      over: date < today || (date === today && toMinutes(finish) <= nowMins),
      price,
      cost: null,
    });
  };

  for (const t of trials) if (t.classes) add(t.student_id, classOf(t.classes, prices), t.session_date, "trial");
  for (const m of makeups) {
    if (!m.classes) continue;
    const cls = classOf(m.classes, prices);
    const joined = students.some((s) => s.id === m.student_id && s.student_class_enrolments.some((e) => e.is_active && e.classes?.id === cls.id && toSgDate(e.enrolled_at) <= m.session_date));
    const price = joined ? cls.price : prices.get(m.home_class_id) ?? null;
    add(m.student_id, { ...cls, categoryId: m.category_id }, m.session_date, "makeup", price);
  }

  for (const student of students) {
    if (!student.is_active) continue;
    for (const e of student.student_class_enrolments) {
      if (!e.is_active || !e.classes) continue;
      const cls = classOf(e.classes, prices);
      const from = [begin, toSgDate(e.enrolled_at)].sort()[1];
      for (const s of sessions) {
        if (s.class_id !== cls.id || s.session_date < from) continue;
        const extra = s.off_schedule_reason !== null || dayOfWeekOf(s.session_date) !== cls.day;
        add(student.id, cls, s.session_date, extra ? "extra" : "class");
      }
      if (!e.classes.is_active || from > end) continue;
      for (const date of expectedLessonDates(cls.day, from, end)) {
        if (!closed.has(`${cls.schoolId}:${date}`)) add(student.id, cls, date, "class");
      }
    }
  }

  return [...out.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.child.localeCompare(b.child)
  );
}

export function covers(pack: Pack, childId: string, cls: ClassInfo, date: string): boolean {
  return (
    pack.schoolId === cls.schoolId &&
    (pack.childId === null || pack.childId === childId) &&
    (pack.categoryId === null || pack.categoryId === cls.categoryId) &&
    (pack.startsOn === null || pack.startsOn <= date) &&
    (pack.endsOn === null || pack.endsOn >= date)
  );
}

export const drawOrder = (a: Pack, b: Pack) =>
  Number(a.childId === null) - Number(b.childId === null) ||
  (a.endsOn ?? "9999").localeCompare(b.endsOn ?? "9999") ||
  Number(a.confirmedAt > b.confirmedAt) - Number(a.confirmedAt < b.confirmedAt) ||
  a.id.localeCompare(b.id);

export function withCosts(lessons: Lesson[], packs: Pack[], known: string): Lesson[] {
  const left = new Map(packs.map((p) => [p.id, p.left]));
  const held = new Map<string, number>();
  const order = [...packs].sort(drawOrder);
  return lessons.map((l) => {
    if (l.cancelled || l.notice) return l;
    const pack = order.find((p) => (left.get(p.id) ?? 0) > 0 && covers(p, l.childId, l.cls, l.date));
    if (l.kind === "trial") {
      if (pack) held.set(pack.id, (held.get(pack.id) ?? 0) + 1);
      return { ...l, cost: { from: "trial" } };
    }
    if (pack && l.date > known) return { ...l, cost: { from: "ask" } };
    if (pack && left.get(pack.id)! <= (held.get(pack.id) ?? 0)) {
      left.set(pack.id, left.get(pack.id)! - 1);
      return { ...l, cost: { from: "ask" } };
    }
    if (pack) left.set(pack.id, (left.get(pack.id) ?? 0) - 1);
    const cost: Cost = pack
      ? { from: "package", packageId: pack.id }
      : !l.price
        ? { from: "ask" }
        : { from: "invoice", price: l.price, month: l.date.slice(0, 7) };
    return { ...l, cost };
  });
}

export function undecidedShares(lessons: Lesson[], packs: Pack[], paysInLessonOrder: (schoolId: string) => boolean): Lesson[] {
  const from = (l: Lesson, p: Pack) => l.cost?.from === "package" && l.cost.packageId === p.id;
  const unpaid = (l: Lesson) => l.cost?.from === "invoice" || (l.cost?.from === "ask" && !l.price);
  const wants = (l: Lesson, p: Pack) => covers(p, l.childId, l.cls, l.date);
  const leftBefore = (p: Pack, date: string) => p.left - lessons.filter((l) => l.date < date && from(l, p)).length;
  const answers = new Map<string, Cost>();
  for (const pack of packs) {
    if (pack.childId !== null || paysInLessonOrder(pack.schoolId)) continue;
    for (const date of new Set(lessons.filter((l) => from(l, pack)).map((l) => l.date))) {
      const day = lessons.filter((l) => l.date === date);
      const left = day.filter((l) => from(l, pack)).length;
      const rivals = day.filter((l) => from(l, pack) || (unpaid(l) && wants(l, pack)));
      const others = packs.filter((p) => p.id !== pack.id && leftBefore(p, date) > 0);
      if (rivals.length === left || new Set(rivals.map((l) => l.childId)).size < 2) continue;
      if (rivals.some((l) => others.some((p) => wants(l, p)))) continue;
      const prices = [...new Set(rivals.map((l) => l.price ?? 0))].sort((a, b) => a - b);
      for (const l of rivals) {
        answers.set(l.key, { from: "shared", left, lessons: rivals.length, later: pack.left > left, date, prices: prices[0] > 0 ? prices : [] });
      }
    }
  }
  return lessons.map((l) => ({ ...l, cost: answers.get(l.key) ?? l.cost }));
}

export function pastLessons(rows: PastRow[], names: Map<string, string>, taught: ReadonlyMap<string, string>): PastLesson[] {
  return rows
    .flatMap((s) =>
      s.attendance.map((a) => ({
        key: `${a.student_id}:${s.id}`,
        sessionId: s.id,
        childId: a.student_id,
        child: names.get(a.student_id) ?? "Your child",
        schoolId: s.classes?.tenant_id ?? "",
        title: s.classes?.title ?? "Lesson",
        colour: s.classes?.colour ?? null,
        coach: coachTitle(taught.get(s.id)),
        date: s.session_date,
        start: s.start_time,
        status: a.status,
      }))
    )
    .sort((a, b) => b.date.localeCompare(a.date) || (b.start ?? "").localeCompare(a.start ?? "") || a.child.localeCompare(b.child));
}
