import type { EstimateRow, MissRow } from "../dao/family.rpc";
import type { Family, Lesson, Pack } from "../types";
import type { Miss } from "./missText";

const MAX_LESSONS = 500;
type Request = { student: string; class: string; day: string };
type Read = (school: string, lessons: Request[]) => PromiseLike<{ data: EstimateRow[] | null; error: unknown }>;
type FutureHoliday = { student_id: string; lesson_sessions: { class_id: string; session_date: string } | null };
type ReadHolidays = (ids: string[], today: string, through: string) =>
  PromiseLike<{ data: FutureHoliday[] | null; count: number | null; error: unknown }>;

function unavailable(l: Lesson): Lesson {
  if (l.cancelled || l.notice) return { ...l, price: null, cost: null };
  return { ...l, price: null, cost: { from: l.kind === "trial" ? "trial" : "ask" } };
}

export function staleFamily(family: Family): Family {
  return { ...family, billing: "unavailable", upcoming: family.upcoming.filter((l) => !l.over).map(unavailable) };
}

export function validRequest(lessons: readonly Lesson[]) {
  return lessons.length > 0 && lessons.length <= MAX_LESSONS && new Set(lessons.map((l) => l.key)).size === lessons.length;
}

function checkedPrices(lessons: Lesson[], rows: EstimateRow[], packs: Pack[]) {
  if (rows.length !== lessons.length) return null;
  const requested = new Map(lessons.map((l) => [l.key, l]));
  const result = new Map<string, Lesson>();
  for (const row of rows) {
    const key = `${row.student_id}:${row.class_id}:${row.day}`;
    const lesson = requested.get(key);
    if (!lesson || result.has(key)) return null;
    const { price, credit_id } = row;
    if (price !== null && (!Number.isFinite(price) || price <= 0)) return null;
    if (credit_id !== null && !packs.some((p) => p.id === credit_id && p.schoolId === lesson.cls.schoolId &&
        (p.childId === null || p.childId === lesson.childId))) return null;
    result.set(key, {
      ...lesson, price,
      cost: lesson.notice ? null : credit_id ? { from: "package", packageId: credit_id }
        : price ? { from: "invoice", price, month: lesson.date.slice(0, 7) } : { from: "ask" },
    });
  }
  return result;
}

async function withoutHolidays(family: Family, read: ReadHolidays) {
  const future = family.upcoming.filter((l) => l.date > family.today);
  if (!future.length) return family.upcoming;
  const children = [...new Set(future.map((l) => l.childId))];
  const through = future.reduce((last, l) => l.date > last ? l.date : last, family.today);
  const { data, count, error } = await read(children, family.today, through);
  if (error || !data || count !== data.length) throw new Error("Incomplete holiday marks");
  const marked = new Set<string>();
  for (const { student_id, lesson_sessions: session } of data) {
    if (!children.includes(student_id) || !session?.class_id || !session.session_date ||
        session.session_date <= family.today || session.session_date > through) throw new Error("Invalid holiday mark");
    marked.add(`${student_id}:${session.class_id}:${session.session_date}`);
  }
  if (marked.size !== count) throw new Error("Duplicate holiday marks");
  return family.upcoming.filter((l) => !marked.has(l.key));
}

export async function estimateAttendance(family: Family, read: Read, readHolidays: ReadHolidays): Promise<Family> {
  let upcoming: Lesson[];
  try {
    upcoming = await withoutHolidays(family, readHolidays);
  } catch {
    return staleFamily(family);
  }
  const attending = new Map<string, Lesson[]>();
  const noticed = new Map<string, Lesson[]>();
  for (const lesson of upcoming) {
    if (lesson.cancelled || lesson.kind === "trial" || (lesson.notice && lesson.over)) continue;
    const schools = lesson.notice ? noticed : attending;
    const school = lesson.cls.schoolId;
    const rows = schools.get(school) ?? [];
    rows.push(lesson);
    schools.set(school, rows);
  }
  const answers = new Map<string, Lesson>();
  await Promise.all([...attending, ...noticed].map(async ([school, lessons]) => {
    if (!validRequest(lessons)) return;
    try {
      const { data, error } = await read(school, lessons.map((l) => ({ student: l.childId, class: l.cls.id, day: l.date })));
      if (error || !data) return;
      checkedPrices(lessons, data, family.packs)?.forEach((lesson, key) => answers.set(key, lesson));
    } catch {
      return;
    }
  }));
  return { ...family, upcoming: upcoming.filter((l) => !l.over).map((l) => answers.get(l.key) ?? unavailable(l)) };
}

export function checkedMisses(lessons: readonly Lesson[], rows: MissRow[]) {
  if (!validRequest(lessons) || rows.length !== lessons.length) return null;
  const requested = new Map(lessons.map((l) => [l.key, l]));
  const costs = new Map<string, Miss>();
  let hours: number | null = null;
  for (const row of rows) {
    const key = `${lessons[0].childId}:${row.class_id}:${row.session_date}`;
    const lesson = requested.get(key);
    if (!lesson || costs.has(key)) return null;
    const { cost, deadline, notice_hours: notice, told_in_time: told } = row;
    if (cost !== "free" && cost !== "adhoc" && cost !== "package") return null;
    if (lesson.notice ? typeof told !== "boolean" : told !== null) return null;
    if (deadline === null) {
      if (cost !== "free" || notice !== null) return null;
    } else {
      if (typeof deadline !== "string" || !/(?:Z|[+-]\d{2}:\d{2})$/.test(deadline) || !Number.isFinite(Date.parse(deadline)) ||
          notice === null || !Number.isInteger(notice) || notice < 0) return null;
      const start = Date.parse(`${lesson.date}T${lesson.start}+08:00`);
      if (Date.parse(deadline) + notice * 3_600_000 !== start) return null;
      hours = Math.max(hours ?? 0, notice);
    }
    costs.set(key, { cost, deadline, told, individual: lesson.price });
  }
  return { costs, hours };
}
