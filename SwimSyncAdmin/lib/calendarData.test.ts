import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ notices: 0, sessions: 0, marksEach: 0, failing: "", asked: [] as number[], coaches: [] as object[] }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => {
      let ids: string[] = [];
      let from = 0;
      let to = 999;
      const rows = () => {
        if (table === "lesson_sessions") return Array.from({ length: h.sessions }, (_, i) => ({ id: `s${i}`, class_id: "c", session_date: "2026-12-01" }));
        if (table === "absence_notices") return Array.from({ length: h.notices }, (_, i) => ({ id: `n${i}`, student_id: `k${i}`, class_id: "c", session_date: "2026-12-01", received_at: "2026-11-30T09:00:00Z" })).slice(from, to + 1);
        if (table === "coaches") return h.coaches;
        if (table !== "attendance") return [];
        h.asked.push(ids.length);
        return ids.flatMap((id) => Array.from({ length: h.marksEach }, (_, i) => ({ lesson_session_id: id, student_id: `k${i}`, status: "present" }))).slice(0, 1000);
      };
      const query: object = new Proxy({}, {
        get: (_target, name) => {
          if (name === "then") return (done: (reply: unknown) => unknown) => Promise.resolve({ data: rows(), count: table === "absence_notices" ? h.notices : null, error: h.failing === table ? { message: "offline" } : null }).then(done);
          return (column: string, value: unknown) => {
            if (name === "range") [from, to] = [Number(column), Number(value)];
            if (name === "in" && column === "lesson_session_id") ids = value as string[];
            return query;
          };
        },
      });
      return query;
    },
    rpc: async () => ({ data: [], error: null }),
  },
}));

import { loadCalendarData } from "./calendarData";

const range = { from: "2026-12-01", to: "2026-12-31" };

beforeEach(() => {
  Object.assign(h, { asked: [], notices: 0, sessions: 0, failing: "", coaches: [] });
});

it("reads every mark of a busy month, though one answer holds at most 1,000", async () => {
  Object.assign(h, { sessions: 200, marksEach: 6 });
  const result = await loadCalendarData(range);
  expect(result.ok && result.data.attendance.length).toBe(1200);
});

it("says so instead of showing part of the marks", async () => {
  Object.assign(h, { sessions: 40, marksEach: 25 });
  expect(await loadCalendarData(range)).toEqual({ ok: false, error: "Too many attendance marks to show reliably — narrow the range." });
});

it("reads every parent's message, and fails rather than leaving them out", async () => {
  h.notices = 1001;
  const result = await loadCalendarData(range);
  expect(result.ok && result.data.notices.length).toBe(1001);
  h.failing = "absence_notices";
  expect(await loadCalendarData(range)).toEqual({ ok: false, error: "offline" });
});

it("tells coaches with one name apart in the filter, and keeps the plain name on lessons", async () => {
  h.coaches = [["k2", "Ben", "b2@x.test"], ["k1", "Ben", "b1@x.test"], ["k3", "Ann", "a@x.test"]]
    .map(([id, full_name, email]) => ({ id, profiles: { full_name, email } }));
  const result = await loadCalendarData(range);
  if (!result.ok) throw new Error(result.error);
  expect(result.data.coachOptions).toEqual([
    { id: "k3", name: "Ann" }, { id: "k1", name: "Ben · b1@x.test" }, { id: "k2", name: "Ben · b2@x.test" },
  ]);
  expect(result.data.coachNames.get("k1")).toBe("Ben");
});
