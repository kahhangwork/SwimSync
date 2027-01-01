import { beforeEach, expect, it, vi } from "vitest";
import { loadAbsenceNotices, loadGuestsNow, loadLessonReads, loadMarksNow, loadSessionReads, loadStudentPicker } from "./lessonDetail.repo";

const id = (n: number) => "16970000-0000-0000-0000-" + String(n).padStart(12, "0");
const classId = id(1);
const sessionId = id(2);
const day = "2026-09-15";
const booking = { id: id(3), student_id: id(4), students: { full_name: "Test" } };
const enrolment = { ...booking, enrolled_at: "2026-09-01T00:00:00+08:00", unenrolled_at: null };
const attendance = { student_id: id(4), status: "present", marked_at: "2026-09-19T10:20:00+08:00", marker: { full_name: "Lee Wei" } };
type Request = {
  table: string; fields?: string; exact: boolean; filters: Record<string, unknown>; order: string[]; from: number; to: number;
};
type Response = { data: unknown[] | null; count: number | null; error?: { message: string } };
let requests: Request[];
let read: (request: Request) => Response;

function from(table: string) {
  const request: Request = { table, exact: false, filters: {}, order: [], from: 0, to: 999 };
  requests.push(request);
  const chain = {
    select(fields: string, options?: { count?: string }) {
      if (table === "absence_notices") request.fields = fields;
      request.exact = options?.count === "exact";
      return chain;
    },
    order(key: string) { request.order.push(key); return chain; },
    eq(key: string, value: unknown) { request.filters[key] = value; return chain; },
    is(key: string, value: unknown) { request.filters[key] = value; return chain; },
    in(key: string, value: unknown) { request.filters[key] = value; return chain; },
    range(start: number, end: number) { request.from = start; request.to = end; return chain; },
    limit() { return chain; },
    maybeSingle: async () => ({ data: null, error: null }),
    then(resolve: (response: Response) => void) { resolve(read(request)); },
  };
  return chain;
}

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => from(table),
    auth: { getSession: async () => ({ data: { session: null }, error: null }) },
    rpc: async () => ({ data: [], error: null }),
  },
}));

const lesson = () => loadLessonReads(classId, day);
const session = () => loadSessionReads(sessionId);
const empty = { data: [], count: 0 };
beforeEach(() => {
  requests = [];
  read = () => empty;
});

it("reads and verifies all 1001 enrolments, trials, makeups and attendance marks with unchanged scope", async () => {
  const ids = Array.from({ length: 1001 }, (_, n) => id(n + 20));
  const data = new Map<string, unknown[]>([
    ["student_class_enrolments", ids.map(student_id => ({ ...enrolment, id: student_id, student_id }))],
    ["trial_bookings", ids.map(student_id => ({ ...booking, id: student_id, student_id }))],
    ["makeup_bookings", ids.map(student_id => ({ ...booking, id: student_id, student_id }))],
    ["attendance", ids.map(student_id => ({ ...attendance, student_id }))],
  ]);
  read = ({ table, from, to }) => {
    const rows = data.get(table) ?? [];
    return { data: rows.slice(from, to + 1), count: rows.length };
  };
  const lessonReads = await lesson();
  const sessionReads = await session();
  expect(lessonReads).toHaveLength(11);
  expect(sessionReads).toHaveLength(3);
  for (const result of [lessonReads[4], lessonReads[5], lessonReads[6], sessionReads[0]]) {
    expect(result.data?.map(row => row.student_id)).toEqual(ids);
  }
  for (const table of data.keys()) {
    const filters = table === "attendance" ? { lesson_session_id: sessionId }
      : table === "student_class_enrolments" ? { class_id: classId }
      : { class_id: classId, session_date: day, cancelled_at: null };
    expect(requests.filter(r => r.table === table)).toEqual([0, 1000, 0, 1000].map(from => ({
      table, exact: true, filters, order: [table === "attendance" ? "student_id" : "id"], from, to: from + 999,
    })));
  }
});

it("retains separate enrolment spans for the same student", async () => {
  read = r => r.table === "student_class_enrolments" ? {
    data: [{ ...enrolment, unenrolled_at: "2026-09-02T00:00:00+08:00" },
      { ...enrolment, id: id(8), enrolled_at: "2026-09-03T00:00:00+08:00" }], count: 2,
  } : empty;
  expect((await lesson())[4].data).toHaveLength(2);
});

it.each([
  ["coaches", 3, { id: id(6), profiles: undefined }],
  ["coaches", 3, { id: id(6), profiles: {} }],
  ["student_class_enrolments", 4, { ...enrolment, students: undefined }],
  ["student_class_enrolments", 4, { ...enrolment, enrolled_at: "invalid" }],
  ["student_class_enrolments", 4, { ...enrolment, unenrolled_at: "invalid" }],
  ["trial_bookings", 5, { ...booking, students: undefined }],
  ["makeup_bookings", 6, { ...booking, students: {} }],
  ["makeup_bookings", 6, { ...booking, student_id: null }],
] as const)("rejects incomplete %s data %j %j", async (table, index, row) => {
  read = r => r.table === table ? { data: [row], count: 1 } : empty;
  const result = (await lesson())[index];
  expect(result.error?.message).toBeTruthy();
  expect(result.data).toBeNull();
});

it.each([
  { data: [attendance], count: 2 },
  { data: [attendance, attendance], count: 2 },
  { data: [{ ...attendance, status: "invalid" }], count: 1 },
  { data: [{ ...attendance, marked_at: null }], count: 1 },
  { data: null, count: 0 },
  { data: [attendance], count: null },
  { data: [], count: 0, error: { message: "" } },
])("fails closed for a partial attendance result %j", async response => {
  read = r => r.table === "attendance" ? response : empty;
  const [result] = await session();
  expect(result.error?.message).toBeTruthy();
  expect(result.data).toBeNull();
});

it("never substitutes an empty roster for a failed later trial page", async () => {
  read = r => r.table !== "trial_bookings" ? empty : r.from
    ? { data: null, count: null, error: { message: "Trial read failed" } }
    : { data: Array.from({ length: 1000 }, (_, n) => ({ ...booking, id: id(n + 1) })), count: 1001 };
  expect((await lesson())[5]).toMatchObject({ data: null, error: { message: "Trial read failed" } });
});

it("loads the full student picker and checks each student's class embeds", async () => {
  let broken = true;
  const kids = Array.from({ length: 1001 }, (_, n) => ({ id: id(n + 20), full_name: "Test", date_of_birth: n ? null : "2019-02-03", is_active: true }));
  read = r => {
    if (r.table === "students") return { data: kids.slice(r.from, r.to + 1), count: kids.length };
    if (r.table === "student_class_enrolments" && (r.filters.student_id as string[])?.includes(id(1020))) {
      const classes = broken ? null : { id: classId, category_id: id(6), title: "Test class", day_of_week: "monday", start_time: "07:00" };
      return { data: [{ id: id(7), student_id: id(1020), is_active: true, classes }], count: 1 };
    }
    return empty;
  };
  const result = await loadStudentPicker();
  expect(result.error?.message).toBeTruthy();
  expect(result.data).toBeNull();
  const batches = requests.filter(r => r.filters.student_id).map(r => r.filters.student_id as string[]);
  expect(batches.every(batch => batch.length <= 100)).toBe(true);
  expect(batches.flat()).toEqual(kids.map(kid => kid.id));
  broken = false;
  const complete = await loadStudentPicker();
  expect(complete.error).toBeNull();
  expect(complete.data?.map(kid => kid.id)).toEqual(kids.map(kid => kid.id));
  expect(complete.data?.[0].date_of_birth).toBe("2019-02-03");
  expect(complete.data?.[1000].student_class_enrolments).toEqual([
    { is_active: true, classes: { id: classId, category_id: id(6), title: "Test class", day_of_week: "monday", start_time: "07:00" } },
  ]);
});

it("never queries the guest picker on initial lesson load", async () => {
  await lesson();
  expect(requests.some(r => r.table === "students" || r.filters.student_id)).toBe(false);
});

it("keeps roster and coach IDs when RLS hides only the embedded names", async () => {
  read = ({ table }) => {
    if (table === "coaches") return { data: [{ id: id(6), profiles: null }], count: 1 };
    if (table === "student_class_enrolments") return { data: [{ ...enrolment, students: null }], count: 1 };
    if (table === "trial_bookings" || table === "makeup_bookings") {
      return { data: [{ ...booking, students: null }], count: 1 };
    }
    return empty;
  };
  const results = await lesson();
  expect(results[3]).toMatchObject({ error: null, data: [{ id: id(6), profiles: null }] });
  for (const index of [4, 5, 6] as const) {
    expect(results[index]).toMatchObject({ error: null, data: [{ student_id: booking.student_id, students: null }] });
  }
});

it("reads only the messages that still stand for this lesson, and refuses a half answer", async () => {
  const notice = { id: id(9), student_id: id(4), received_at: "2026-09-14T09:00:00.123456+00:00", source: "school" };
  read = () => ({ data: [notice], count: 1 });
  expect((await loadAbsenceNotices(classId, day)).data).toEqual([notice]);
  expect(requests[0].fields?.split(", ")).toContain("source");
  expect(requests[0]).toMatchObject({ table: "absence_notices", filters: { class_id: classId, session_date: day, withdrawn_at: null } });
  read = () => ({ data: [{ ...notice, received_at: null }], count: 1 });
  expect((await loadAbsenceNotices(classId, day)).error).not.toBeNull();
});

it("reads the marks as they are now, and who made each", async () => {
  const mark = { student_id: id(4), status: "absent", marked_at: "2026-09-19T10:20:00+08:00", marked_by: id(7), marker: { full_name: "Olive" } };
  read = () => ({ data: [mark], count: 1 });
  expect((await loadMarksNow(id(1))).data).toEqual([mark]);
  expect(requests[0]).toMatchObject({ table: "attendance", filters: { lesson_session_id: id(1) } });
  read = () => ({ data: [{ ...mark, status: "gone" }], count: 1 });
  expect((await loadMarksNow(id(1))).error).not.toBeNull();
});

it("reads which bookings still stand, or nothing when either list fails", async () => {
  const booking = { id: id(8), student_id: id(4), students: { full_name: "Cal" } };
  read = r => (r.table === "trial_bookings" ? { data: [booking], count: 1 } : empty);
  expect(await loadGuestsNow(classId, day)).toEqual(new Set([id(8)]));
  expect(requests[0]).toMatchObject({ filters: { class_id: classId, session_date: day, cancelled_at: null } });
  read = r => (r.table === "trial_bookings" ? { data: [booking], count: 1 } : { data: null, count: null, error: { message: "down" } });
  expect(await loadGuestsNow(classId, day)).toBeNull();
});

it.each([undefined, 5])("refuses a student list with birthday %j", async date_of_birth => {
  read = r => r.table === "students" ? { data: [{ id: id(20), full_name: "Test", is_active: true, date_of_birth }], count: 1 } : empty;
  expect(await loadStudentPicker()).toMatchObject({ data: null, error: { message: expect.stringContaining("Incomplete") } });
});
