import { beforeEach, expect, it, vi } from "vitest";
import {
  loadActiveClasses, loadAttendance, loadBookings, loadCategories, loadFutureLiveTrial, loadStudents, loadTrialRates,
} from "./trials.repo";
import { studentPackageCoverage } from "./trials.rpc";

type Query = {
  table: string; fields?: string; exact: boolean; order: [string, boolean][]; filters: Record<string, unknown>; from: number; to: number;
};
type Response = { data: unknown[] | null; count: number | null; error?: { message: string } };
let requests: Query[];
let read: (q: Query) => Response;

function query(table: string, opts?: { count: string }) {
  const q: Query = { table, exact: opts?.count === "exact", order: [], filters: {}, from: 0, to: 999 };
  requests.push(q);
  const chain = {
    select(_fields: string, options?: { count: string }) { q.fields = _fields; q.exact = options?.count === "exact"; return chain; },
    order(key: string, options?: { ascending?: boolean }) { q.order.push([key, options?.ascending ?? true]); return chain; },
    eq(key: string, value: unknown) { q.filters[key] = value; return chain; },
    is(key: string, value: unknown) { q.filters[key] = value; return chain; },
    gte(key: string, value: unknown) { q.filters[key] = value; return chain; },
    in(key: string, value: string[]) { q.filters[key] = value; return chain; },
    limit(n: number) { q.to = n - 1; return chain; },
    range(start: number, end: number) { q.from = start; q.to = end; return chain; },
    then(resolve: (result: Response) => void) { resolve(read(q)); },
  };
  return chain;
}

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (name: string) => query(name),
    rpc: (name: string, _args: unknown, opts?: { count: string }) => query(name, opts),
  },
}));

const id = (n: number) => "169d0000-0000-0000-0000-" + String(n).padStart(12, "0");
const ids = Array.from({ length: 1001 }, (_, n) => id(n + 10));
const date = "2028-02-29";
const empty = { data: [], count: 0 };
beforeEach(() => {
  requests = [];
  read = () => empty;
});

it("pages 1001 matching rows in stable order and retains hidden booking names", async () => {
  const rows = ids.map(key => ({
    id: key, class_id: id(1), student_id: key, students: null, classes: null, session_date: date,
    title: "Lane", day_of_week: "tuesday", start_time: "09:00:00", name: "Group", category_id: key, rate: 3, effective_from: date,
  }));
  read = q => ({ data: rows.slice(q.from, q.to + 1), count: rows.length });
  const [bookings, classes, categories, rates] = await Promise.all([
    loadBookings(), loadActiveClasses(), loadCategories(), loadTrialRates(),
  ]);
  expect(bookings.data?.map(row => row.id)).toEqual(ids);
  expect(classes.data?.map(row => row.id)).toEqual(ids);
  expect(categories.data?.map(row => row.id)).toEqual(ids);
  expect(rates.data?.map(row => row.category_id)).toEqual(ids);
  expect(rates.data?.[0]).toEqual({ category_id: ids[0], rate: 3, effective_from: date });
  expect(requests.every(q => q.exact && q.order.at(-1)?.[0] === "id")).toBe(true);
  expect(requests.filter(q => q.from === 1000)).toHaveLength(8);
  expect(requests.find(q => q.table === "classes")?.filters).toEqual({ is_active: true });
  expect(requests.find(q => q.table === "trial_bookings")?.filters).toEqual({ cancelled_at: null });
  expect(requests.find(q => q.table === "trial_rates")?.order[0]).toEqual(["effective_from", false]);
});

it("loads all students and batches active enrolments for eligibility", async () => {
  const students = ids.map(key => ({ id: key, full_name: "Test", date_of_birth: null, is_active: true }));
  read = q => {
    if (q.table === "students") return { data: students.slice(q.from, q.to + 1), count: students.length };
    const keys = q.filters.student_id as string[];
    return keys.includes(ids[1000]) ? { data: [{ id: id(2), student_id: ids[1000], is_active: true }], count: 1 } : empty;
  };
  const result = await loadStudents();
  expect(result.data?.map(student => student.id)).toEqual(ids);
  expect(result.data?.[0].student_class_enrolments).toEqual([]);
  expect(result.data?.[1000].student_class_enrolments).toEqual([{ is_active: true }]);
  const batches = requests.filter(q => q.table === "student_class_enrolments");
  expect(batches.every(q => q.filters.is_active === true && q.exact && (q.filters.student_id as string[]).length <= 100)).toBe(true);
  expect(batches.flatMap(q => q.filters.student_id)).toEqual(ids);
});

it("reads 1001 attendance marks without duplicating the student ID filter", async () => {
  const marks = ids.map(key => ({ id: key, student_id: id(1), lesson_sessions: { session_date: date } }));
  read = q => ({ data: marks.slice(q.from, q.to + 1), count: marks.length });
  const result = await loadAttendance([{ student_id: id(1), session_date: date }, { student_id: id(1), session_date: date }]);
  expect(result.data).toHaveLength(1001);
  expect(result.data?.[1000]).toEqual({ student_id: id(1), lesson_sessions: { session_date: date } });
  expect(requests.every(q => q.exact && q.order[0][0] === "id")).toBe(true);
  expect(requests[0].filters).toEqual({ student_id: [id(1)], "lesson_sessions.session_date": [date] });
});

it("keeps complete student, parent and tenant coverage triples", async () => {
  const rows = ids.map(parent_id => ({ student_id: id(1), parent_id, tenant_id: id(2), coverage: "ad_hoc" }));
  read = q => ({ data: rows.slice(q.from, q.to + 1), count: rows.length });
  expect((await studentPackageCoverage()).data).toEqual(rows);
  expect(requests[0]).toMatchObject({ table: "student_package_coverage", exact: true,
    order: [["student_id", true], ["parent_id", true], ["tenant_id", true]] });
  read = () => ({ data: [rows[0], rows[0]], count: 2 });
  expect((await studentPackageCoverage()).error?.message).toBeTruthy();
});

it.each([loadBookings, loadCategories, loadActiveClasses, loadTrialRates, loadStudents,
  studentPackageCoverage, () => loadAttendance([{ student_id: id(1), session_date: date }])])("rejects failed or partial pages for %s", async load => {
  for (const response of [{ data: [], count: 1 }, { data: null, count: null, error: { message: "" } }]) {
    read = () => response;
    const result = await load();
    expect(result.error?.message).toBeTruthy();
    expect(result.data).toBeNull();
  }
});

it("does not turn a failed nested enrolment read into trial eligibility", async () => {
  read = q => q.table === "students"
    ? { data: [{ id: id(1), full_name: "Test", date_of_birth: null, is_active: true }], count: 1 }
    : { data: null, count: null, error: { message: "Denied" } };
  expect(await loadStudents()).toEqual({ data: null, error: { message: "Denied" } });
});

it("rejects an invalid trial rate rather than pricing at zero", async () => {
  read = () => ({ data: [{ id: id(1), category_id: id(2), effective_from: date, rate: null }], count: 1 });
  expect((await loadTrialRates()).error?.message).toBeTruthy();
});

it("preserves the single earliest future live booking check", async () => {
  await loadFutureLiveTrial(id(1), date);
  expect(requests[0]).toMatchObject({
    table: "trial_bookings", filters: { student_id: id(1), cancelled_at: null, session_date: date },
    order: [["session_date", true]], to: 0,
  });
});

it("keeps only requested student and date pairs within each attendance batch", async () => {
  const next = "2028-03-01";
  const rows = [date, next].flatMap((session_date, n) => [1, 2].map(i => ({
    id: id(10 * n + i), student_id: id(i), lesson_sessions: { session_date },
  })));
  read = () => ({ data: rows, count: rows.length });
  const result = await loadAttendance([{ student_id: id(1), session_date: date }, { student_id: id(2), session_date: next }]);
  expect(result.data?.map(row => [row.student_id, row.lesson_sessions.session_date])).toEqual([[id(1), date], [id(2), next]]);
  expect(requests[0].filters["lesson_sessions.session_date"]).toEqual([date, next]);
});

it("asks for the birthday that tells two same-name children apart, and refuses a broken one", async () => {
  await loadBookings();
  await loadStudents();
  expect(requests.map(q => q.fields)).toEqual([expect.stringContaining("students(full_name, date_of_birth)"),
    expect.stringContaining("date_of_birth")]);
  const kid = { full_name: "Test", date_of_birth: "2019-02-30", is_active: true };
  read = q => ({ data: [{ id: id(1), student_id: id(2), class_id: id(3), session_date: date, students: kid, classes: null, ...(q.table === "students" && kid) }], count: 1 });
  expect((await loadBookings()).error?.message).toBeTruthy();
  expect((await loadStudents()).error?.message).toBeTruthy();
});

it("reads the class colour, and refuses one that is neither text nor empty", async () => {
  const booking = (classes: object) => () => ({ data: [{ id: id(1), student_id: id(2), class_id: id(3), session_date: date, students: null, classes }], count: 1 });
  for (const colour of ["rose", null]) {
    read = booking({ title: "Lane", colour });
    expect((await loadBookings()).data?.[0].classes).toEqual({ title: "Lane", colour });
  }
  expect(requests[0].fields).toContain("(title, colour)");
  for (const classes of [{ title: "Lane", colour: 3 }, { title: "Lane" }]) {
    read = booking(classes);
    expect((await loadBookings()).error?.message).toBeTruthy();
  }
});
