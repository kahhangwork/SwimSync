import { describe, expect, it, vi } from "vitest";
import {
  fetchCoachChoices, fetchCoachPage, loadAttendance, loadEnrolments, loadMakeups, loadSessionCoaches, loadTrials,
} from "./coaches.repo";

const { rpc, from } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc, from } }));

const id = "16800000-0000-0000-0000-000000000001";
const row = { id, profile_id: "16800000-0000-0000-0000-000000000002", full_name: "Twin",
  email: "—", phone: null, class_titles: ["Lane", "Wave"], disabled_at: null };
const query = { search: "%_,", searchField: "all" as const, sort: { key: "classes" as const, dir: "desc" as const },
  offset: 0, limit: 50, filters: { full_name: [id], phone: [null] } };
const page = { rows: [row], offset: 0, total: 1, scopeTotal: 1, revision: "a".repeat(64) };

it("preserves the literal query and accepts more class choices than coaches", async () => {
  const before = rpc.mock.calls.length;
  const choices = { ...page, total: 2, rows: [{ value: id, label: "Lane" }, { value: row.profile_id, label: "Wave" }] };
  rpc.mockResolvedValueOnce({ data: page }).mockResolvedValueOnce({ data: choices });
  expect(await fetchCoachPage(query)).toMatchObject(page);
  expect(await fetchCoachChoices(query, "classes")).toMatchObject(choices);
  expect(rpc.mock.calls.slice(before)).toEqual(["", "classes"].map(p_column => ["coach_table", { p_query: query, p_column }]));
});

it("reports a fallback when the coach RPC returns an empty error message", async () => {
  rpc.mockResolvedValueOnce({ data: null, error: { message: "" } });
  await expect(fetchCoachPage(query)).rejects.toThrow(new Error("Could not load coaches."));
});

it.each([{ profile_id: null }, { class_titles: [null] }, { disabled_at: false }, { id: "" }])(
  "rejects malformed coach data %j", async patch => {
    rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ ...row, ...patch }] } });
    await expect(fetchCoachPage(query)).rejects.toThrow();
  });

it("allows a blank email choice for an invisible profile", async () => {
  const choices = { ...page, rows: [{ value: null, label: "(Blanks)" }] };
  rpc.mockResolvedValueOnce({ data: choices });
  expect(await fetchCoachChoices(query, "email")).toMatchObject(choices);
});

const sessions = Array.from({ length: 1001 }, (_, i) => ({
  id: "16800003-0000-4000-8000-" + String(i + 1).padStart(12, "0"),
  lesson_sessions: null,
}));

function mockSessions(fail: boolean) {
  const builder = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn(async (start: number, end: number) => fail && start === 1000
      ? { data: null, count: null, error: { message: "offline" } }
      : { data: sessions.slice(start, end + 1), count: sessions.length, error: null }),
  };
  from.mockReturnValue(builder);
  return builder;
}

it("includes override sessions beyond the first thousand for the selected coach", async () => {
  const builder = mockSessions(false);
  const result = await loadSessionCoaches(id);
  expect(result.data).toHaveLength(1001);
  expect(result.data?.[1000]).toEqual(sessions[1000]);
  expect(builder.eq).toHaveBeenCalledWith("coach_id", id);
  expect(builder.order).toHaveBeenCalledWith("id");
  expect(builder.range).toHaveBeenCalledWith(1000, 1999);
});

it("discards incomplete impact data when the second page fails", async () => {
  mockSessions(true);
  const result = await loadSessionCoaches(id);
  expect(result.error?.message).toBe("offline");
  expect(result.data).toBeNull();
});

function mockImpactRows(rows: unknown[]) {
  const builder = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    gte: vi.fn().mockReturnThis(),
    lte: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn().mockResolvedValue({ data: rows, count: rows.length, error: null }),
  };
  from.mockReturnValueOnce(builder);
  return builder;
}

const firstId = "16800004-0000-4000-8000-000000000001";
const secondId = "16800004-0000-4000-8000-000000000002";
const enrolment = {
  id: firstId, class_id: id, student_id: row.profile_id, is_active: true,
  enrolled_at: "2024-02-29T09:15:00+08:00", unenrolled_at: null,
};
const mark = { id: firstId, lesson_session_id: id, student_id: row.profile_id };
const booking = { id: firstId, class_id: id, student_id: row.profile_id, session_date: "2024-02-29" };

describe.each([
  { table: "session_coaches", sample: sessions[0], load: () => loadSessionCoaches(id) },
  { table: "student_class_enrolments", sample: enrolment, load: () => loadEnrolments([id]) },
  { table: "attendance", sample: mark, load: () => loadAttendance([id]) },
  { table: "trial_bookings", sample: booking, load: () => loadTrials([id], [booking.session_date]) },
  { table: "makeup_bookings", sample: booking, load: () => loadMakeups([id], [booking.session_date]) },
])("$table identity", ({ sample, load }) => {
  it.each(["  ", "not-a-uuid", secondId + " "])("discards impact rows with invalid row ID %j", async badId => {
    const builder = mockImpactRows([sample, { ...sample, id: badId }]);
    const result = await load();
    expect(builder.range).toHaveBeenCalled();
    expect(result.error).toBeInstanceOf(Error);
    expect(result.data).toBeNull();
  });
});

it("accepts enrolments with offset timestamps and a nullable end", async () => {
  const ended = { ...enrolment, id: secondId, is_active: false, unenrolled_at: "2024-03-01T09:15:00+08:00" };
  mockImpactRows([enrolment, ended]);
  expect(await loadEnrolments([id])).toEqual({ data: [enrolment, ended], error: null });
});

it.each([
  { student_id: undefined }, { student_id: " " }, { class_id: "" }, { class_id: row.profile_id },
  { student_id: "student" }, { student_id: " " + row.profile_id }, { class_id: "cl1" }, { class_id: id + " " },
  { enrolled_at: null }, { is_active: "true" },
  { enrolled_at: "2024-02-29T24:00:00+08:00" }, { unenrolled_at: "2024-03-01T24:00:00+08:00" },
  { enrolled_at: "unknown" }, { enrolled_at: "2025-02-29T10:00:00+08:00" },
  { unenrolled_at: "unknown" }, { unenrolled_at: "2025-02-29T10:00:00+08:00" },
])("discards enrolments with invalid impact fields %j", async patch => {
  mockImpactRows([enrolment, { ...enrolment, id: secondId, ...patch }]);
  const result = await loadEnrolments([id]);
  expect(result.error).toBeInstanceOf(Error);
  expect(result.error?.message).toBe("Enrolment details are missing.");
  expect(result.data).toBeNull();
});

it("accepts attendance for a requested session", async () => {
  mockImpactRows([mark]);
  expect(await loadAttendance([id])).toEqual({ data: [mark], error: null });
});

it.each([
  { student_id: undefined }, { student_id: " " }, { lesson_session_id: "" }, { lesson_session_id: row.profile_id },
  { student_id: "student" }, { student_id: row.profile_id + " " },
  { lesson_session_id: "s1" }, { lesson_session_id: " " + id },
])("discards attendance with invalid impact fields %j", async patch => {
  mockImpactRows([mark, { ...mark, id: secondId, ...patch }]);
  const result = await loadAttendance([id]);
  expect(result.error).toBeInstanceOf(Error);
  expect(result.error?.message).toBe("Attendance details are missing.");
  expect(result.data).toBeNull();
});

describe.each([
  { table: "trial_bookings", load: loadTrials },
  { table: "makeup_bookings", load: loadMakeups },
])("$table impact", ({ table, load }) => {
  it.each([
    { session_date: "unknown" }, { session_date: "2024-02-30" }, { session_date: undefined },
    { class_id: undefined }, { student_id: undefined }, { class_id: "  " }, { student_id: "  " },
    { class_id: row.profile_id }, { class_id: "cl1" }, { class_id: id + " " },
    { student_id: "student" }, { student_id: row.profile_id + " " },
  ])("discards the entire result on malformed booking fields %j", async patch => {
    const builder = mockImpactRows([booking, { ...booking, id: secondId, ...patch }]);
    const result = await load([id], [booking.session_date]);
    expect(builder.range).toHaveBeenCalled();
    expect(result.error).toBeInstanceOf(Error);
    expect(result.error?.message).toBe("Booking details are missing.");
    expect(result.data).toBeNull();
  });

  it("accepts a booking on a valid leap day", async () => {
    mockImpactRows([booking]);
    expect(await load([id], [booking.session_date])).toEqual({ data: [booking], error: null });
    expect(from).toHaveBeenLastCalledWith(table);
  });

  it("excludes unrequested intermediate dates from a range of 101 requested dates", async () => {
    const dates = Array.from({ length: 100 }, (_, i) => `${1924 + i}-02-01`);
    dates.push(booking.session_date);
    const builder = mockImpactRows([{ ...booking, id: secondId, session_date: "2024-02-28" }, booking]);
    expect(await load([id], dates)).toEqual({ data: [booking], error: null });
    expect(builder.gte).toHaveBeenCalledWith("session_date", dates[0]);
    expect(builder.lte).toHaveBeenCalledWith("session_date", booking.session_date);
  });
});
