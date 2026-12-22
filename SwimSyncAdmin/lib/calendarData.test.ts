import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ sessions: 0, marksEach: 0, asked: [] as number[] }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => {
      let ids: string[] = [];
      const rows = () => {
        if (table === "lesson_sessions") return Array.from({ length: h.sessions }, (_, i) => ({ id: `s${i}`, class_id: "c", session_date: "2026-12-01" }));
        if (table !== "attendance") return [];
        h.asked.push(ids.length);
        return ids.flatMap((id) => Array.from({ length: h.marksEach }, (_, i) => ({ lesson_session_id: id, student_id: `k${i}`, status: "present" }))).slice(0, 1000);
      };
      const query: object = new Proxy({}, {
        get: (_target, name) => {
          if (name === "then") return (done: (reply: unknown) => unknown) => Promise.resolve({ data: rows(), error: null }).then(done);
          return (column: string, value: unknown) => {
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
  h.asked = [];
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
