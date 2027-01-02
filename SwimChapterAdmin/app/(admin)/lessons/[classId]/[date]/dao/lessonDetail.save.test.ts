import { expect, it, vi } from "vitest";
import { saveAdminAttendance } from "../domain/adminAttendanceSave";
import { supabaseSaveDeps } from "./lessonDetail.save";

const calls = vi.hoisted(() => [] as string[]);
const found = vi.hoisted(() => ({ lesson: null as { id: string } | null }));
vi.mock("@/lib/creditNoteEmail", async (original) => ({
  ...(await original<typeof import("@/lib/creditNoteEmail")>()), notifyCreditNoteEmails: async () => {},
}));
vi.mock("@/lib/supabase", () => ({
  supabase: new Proxy({}, {
    get: (_client, method: string) => (table: string) => {
      if (method !== "from") calls.push(`${method} ${table}`);
      const chain: object = new Proxy({}, {
        get: (_chain, step: string) => {
          if (step === "then") return (done: (r: unknown) => void) => done({ data: null, error: null });
          if (step === "maybeSingle") return async () => ({ data: found.lesson, error: null });
          if (step === "single") return async () => ({ data: { id: "lesson" }, error: null });
          return () => {
            if (["select", "insert", "update", "upsert", "delete"].includes(step)) calls.push(`${step} ${table}`);
            return chain;
          };
        },
      });
      return chain;
    },
  }),
}));

it.each([
  ["a new lesson", null, null, ["select lesson_sessions", "insert lesson_sessions", "select lesson_sessions"]],
  ["a lesson found on save", { id: "lesson" }, null, ["select lesson_sessions"]],
  ["a lesson already open", { id: "lesson" }, "lesson", []],
])("an admin save on %s writes its marks and the audit entry, and never the coaches' absences", async (_, lesson, knownSessionId, lookup) => {
  calls.length = 0;
  found.lesson = lesson;
  const result = await saveAdminAttendance({
    deps: supabaseSaveDeps(), classId: "class", date: "2026-08-10", actorProfileId: "admin", knownSessionId,
    entries: [{ studentId: "student", status: "present", prevStatus: null }],
  });
  expect(result).toMatchObject({ ok: true, sessionId: "lesson", sent: 1 });
  expect(calls).toEqual([...lookup, "upsert attendance", "insert audit_log"]);
});
