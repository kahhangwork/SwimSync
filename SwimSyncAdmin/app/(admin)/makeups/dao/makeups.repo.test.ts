import { beforeEach, expect, it, vi } from "vitest";
import {
  loadActiveClasses, loadAttendance, loadBookings, loadOffScheduleSessions, loadPackageTerms, loadParentLinks, loadStudents,
} from "./makeups.repo";
import { packageLiveBalances } from "./makeups.rpc";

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
    not(key: string, op: string, value: unknown) { q.filters[key] = [op, value]; return chain; },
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

const id = (n: number) => "169e0000-0000-0000-0000-" + String(n).padStart(12, "0");
const ids = Array.from({ length: 1001 }, (_, n) => id(n + 10));
const date = "2028-02-29";
const empty = { data: [], count: 0 };
beforeEach(() => {
  requests = [];
  read = () => empty;
});

const home = { id: id(1), category_id: id(2), title: "Lane", day_of_week: "monday", start_time: "09:00:00" };
const balance = {
  parent_package_id: id(4), parent_id: id(3), tenant_id: id(8), category_id: null, expires_on: date,
  live_lessons_remaining: 2,
};

it("reads 1001 active classes, bookings, extras, package children and balances in stable order", async () => {
  const rows = ids.map(key => ({
    ...home, ...balance, id: key, category_id: key, parent_package_id: key, class_id: key,
    session_date: date, start_date: date, student_id: key, students: null, classes: null, day_of_week: "monday",
  }));
  read = q => ({ data: rows.slice(q.from, q.to + 1), count: rows.length });
  const [classes, bookings, extras, children, balances] = await Promise.all([
    loadActiveClasses(), loadBookings(), loadOffScheduleSessions(date), loadPackageTerms(), packageLiveBalances(),
  ]);
  expect(classes.data?.map(r => r.id)).toEqual(ids);
  expect(bookings.data?.map(r => r.class_id)).toEqual(ids);
  expect(extras.data?.map(r => r.class_id)).toEqual(ids);
  expect(children.data?.map(r => r.id)).toEqual(ids);
  expect(balances.data?.map(r => r.parent_package_id)).toEqual(ids);
  expect(requests.every(q => q.exact && q.order.length > 0)).toBe(true);
  expect(requests.filter(q => q.from === 1000)).toHaveLength(10);
  expect(requests.find(q => q.table === "classes")?.filters).toEqual({ is_active: true });
  expect(requests.find(q => q.table === "makeup_bookings")).toMatchObject({
    filters: { cancelled_at: null }, order: [["session_date", true], ["id", true]],
    fields: expect.stringContaining("classes!makeup_bookings_class_id_fkey(title, colour)"),
  });
  expect(requests.find(q => q.table === "lesson_sessions")?.filters).toEqual({
    off_schedule_reason: ["is", null], session_date: date,
  });
  expect(requests.find(q => q.table === "parent_packages")?.filters).toEqual({ status: "active" });
});

it("fetches every active home class beyond the embedded row limit", async () => {
  const rows = ids.map(key => ({ id: key, student_id: id(1), is_active: true, classes: { ...home, id: key } }));
  read = q => q.table === "students"
    ? { data: [{ id: id(1), full_name: "Test", date_of_birth: null, is_active: true }], count: 1 }
    : { data: rows.slice(q.from, q.to + 1), count: rows.length };
  const result = await loadStudents();
  expect(requests[0].filters).toEqual({ is_active: true });
  expect(result.data?.[0].student_class_enrolments?.map(e => e.classes.id)).toEqual(ids);
  expect(requests[1]).toMatchObject({ table: "student_class_enrolments", exact: true,
    filters: { student_id: [id(1)], is_active: true } });
});

it("batches active enrolments and parent links by distinct student IDs", async () => {
  const students = ids.map(key => ({ id: key, full_name: "Test", date_of_birth: null, is_active: true }));
  read = q => {
    if (q.table === "students") return { data: students.slice(q.from, q.to + 1), count: students.length };
    if (q.table === "parent_students") {
      const data = (q.filters.student_id as string[]).map(student_id => ({ student_id, parent_id: id(1) }));
      return { data, count: data.length };
    }
    return empty;
  };
  expect((await loadStudents()).data?.map(r => r.id)).toEqual(ids);
  expect((await loadParentLinks([...ids, ids[0]])).data?.map(r => r.student_id)).toEqual(ids);
  for (const table of ["student_class_enrolments", "parent_students"]) {
    const batches = requests.filter(q => q.table === table);
    expect(batches.flatMap(q => q.filters.student_id)).toEqual(ids);
    expect(batches.every(q => q.exact && (q.filters.student_id as string[]).length <= 100)).toBe(true);
  }
});

it("uses the booking student and date for attendance", async () => {
  read = () => ({ data: [{ id: id(9), student_id: id(1), lesson_sessions: { session_date: date } }], count: 1 });
  const result = await loadAttendance([{ student_id: id(1), session_date: date }]);
  expect(result.error).toBeNull();
  expect(requests[0].filters).toEqual({ student_id: [id(1)], "lesson_sessions.session_date": [date] });
});

it.each([loadBookings, loadActiveClasses, loadStudents, loadPackageTerms, packageLiveBalances,
  () => loadParentLinks([id(1)]), () => loadOffScheduleSessions(date)])("rejects partial or failed %s", async load => {
  for (const response of [{ data: [], count: 1 }, { data: null, count: null, error: { message: "" } }]) {
    read = () => response;
    const result = await load();
    expect(result.error?.message).toBeTruthy();
    expect(result.data).toBeNull();
  }
});

it("does not hide failed enrolment reads as an empty picker", async () => {
  read = q => q.table === "students"
    ? { data: [{ id: id(1), full_name: "Test", date_of_birth: null, is_active: true }], count: 1 }
    : { data: null, count: null, error: { message: "Denied" } };
  expect(await loadStudents()).toEqual({ data: null, error: { message: "Denied" } });
});

it("reads a balance with no end date", async () => {
  read = () => ({ data: [{ ...balance, expires_on: null }], count: 1 });
  expect((await packageLiveBalances()).data).toMatchObject([{ expires_on: null }]);
});

it.each([{ expires_on: undefined }, { expires_on: "2026-02-29" }, { parent_package_id: "bad" }, { live_lessons_remaining: null }])(
  "refuses malformed balances %j", async patch => {
    read = () => ({ data: [{ ...balance, ...patch }], count: 1 });
    expect((await packageLiveBalances()).error?.message).toBeTruthy();
  }
);

it("reads the start date of every active package, shared or for one child", async () => {
  const terms = { id: id(4), student_id: null, start_date: date };
  read = () => ({ data: [terms], count: 1 });
  expect((await loadPackageTerms()).data).toEqual([terms]);
  expect(requests.at(-1)?.filters).toEqual({ status: "active" });
  read = () => ({ data: [{ ...terms, start_date: null }], count: 1 });
  expect((await loadPackageTerms()).error?.message).toBeTruthy();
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
