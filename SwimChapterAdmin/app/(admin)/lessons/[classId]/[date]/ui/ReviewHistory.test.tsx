import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { permissionsFromRows } from "@/lib/permissions";
import { useAbsenceNotices } from "../domain/useAbsenceNotices";
import { useMissedLessons } from "../domain/useMissedLessons";
import { useRosterTable } from "../domain/useRosterTable";
import type { LessonDetail } from "../domain/useLessonDetail";
import type { RosterRow } from "../types";
import { AttendancePanel } from "./AttendancePanel";

const api = vi.hoisted(() => ({
  rpc: vi.fn(), from: vi.fn(), select: vi.fn(), eq: vi.fn(), in: vi.fn(), range: vi.fn(),
  enabled: true, billing: "edit", packages: "edit", operations: "edit",
}));
vi.mock("@/lib/supabase", () => ({ supabase: api }));
vi.mock("@/components/LessonReview", () => ({ useLessonReview: () => ({ enabled: api.enabled }) }));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => ({
  tenantId: "school", userId: "staff",
  perms: permissionsFromRows(["billing", "packages", "operations"].map(area => ({
    area, level: api[area as "billing" | "packages" | "operations"],
  }))),
}) }));
vi.mock("@/lib/chargeTerms.repo", () => ({ readChargeTerms: async () => ({ data: null, error: null }) }));
vi.mock("../dao/missedLessons.repo", () => ({
  readDecisions: async () => ({ data: [], count: 0, error: null }),
  readLinkedStudents: async () => new Set<string>(),
}));

const child = "af000000-0000-4000-8000-000000000001";
const actor = "af000000-0000-4000-8000-000000000002";
const roster: RosterRow[] = [
  { studentId: child, name: "Ava", kind: "enrolled", bookingId: null, expected: true, prev: null },
  { studentId: "two", name: "Ben", kind: "enrolled", bookingId: null, expected: true, prev: null },
  { studentId: "three", name: "Kai", kind: "enrolled", bookingId: null, expected: true, prev: "present" },
];
const at = "2026-09-08T16:17:00Z";
const rows = ["waive", "reverse", "correct", "confirm_family"].map(operation => ({
  student_id: child, actor, operation, reason: "Private " + operation, recorded_at: at,
}));

function Panel({ sessionId = "lesson" }: { sessionId?: string }) {
  const table = useRosterTable(roster);
  const marks = { [child]: null, two: null, three: "present" };
  const ld = {
    roster, sessionId, table, notices: new Map([
      [child, { id: "staff-note", source: "school", received_at: at }],
      ["two", { id: "app-note", source: "parent", received_at: at }],
      ["three", { id: "saved-note", source: "school", received_at: at }],
    ]), base: marks, draft: marks, newRowsAllowed: true, dirty: false, cancelled: null, enrolledCount: 3, guestCount: 0,
    refreshNotices: async () => new Map(),
  } as unknown as LessonDetail;
  const input = { ld, classId: "class", date: "2026-09-09", setSaveMsg: vi.fn() };
  const ml = useMissedLessons(input);
  const an = useAbsenceNotices(input);
  return <AttendancePanel cls={{ capacity: null, is_active: true } as never} ld={ld} sv={{ saving: false } as never}
    an={an} gb={{} as never} ml={ml} />;
}

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(api, { enabled: true, billing: "edit", packages: "edit", operations: "edit" });
  api.rpc.mockImplementation((name: string) => name === "lesson_review_history" ? api : { data: [], count: 0, error: null });
  api.range.mockResolvedValue({ data: rows, count: rows.length, error: null });
  api.from.mockReturnValue(api);
  api.select.mockReturnValue(api);
  api.eq.mockReturnValue(api);
  api.in.mockResolvedValue({ data: [{ id: actor, full_name: "Test Admin" }], count: 1, error: null });
});

const openHistory = async () => {
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Review history" })); });
};

it("reads private reasons on demand for this lesson, showing the actor and Singapore time", async () => {
  const view = render(<Panel />);
  expect(api.rpc.mock.calls.some(([name]) => name === "lesson_review_history")).toBe(false);
  await openHistory();
  expect(api.rpc).toHaveBeenCalledWith("lesson_review_history", { p_school: "school", p_session: "lesson" }, { count: "exact" });
  expect(api.eq).toHaveBeenCalledWith("tenant_id", "school");
  expect(api.in).toHaveBeenCalledWith("id", [actor]);
  for (const event of rows) expect(screen.getByText(event.reason)).toBeTruthy();
  expect(screen.getAllByText(/Test Admin/)).toHaveLength(4);
  expect(screen.getAllByText(/9 Sept 2026.*12:17/i)).toHaveLength(4);
  api.packages = "view";
  view.rerender(<Panel />);
  expect(screen.queryByText("Private correct")).toBeNull();
  expect(screen.queryByRole("button", { name: "Review history" })).toBeNull();
});

it.each(["billing", "packages", "disabled"])("does not request protected history without both edits and active billing (%s)", async mode => {
  if (mode === "disabled") api.enabled = false;
  else if (mode === "packages") api.packages = "view";
  else api.billing = "view";
  await act(async () => { render(<Panel />); });
  expect(screen.queryByRole("button", { name: "Review history" })).toBeNull();
  expect(api.rpc.mock.calls.some(([name]) => name === "lesson_review_history")).toBe(false);
});

it("never shows a partial history as complete or empty", async () => {
  api.range.mockResolvedValue({ data: rows, count: rows.length + 1, error: null });
  render(<Panel />);
  await openHistory();
  expect(screen.getByRole("alert").textContent).toContain("Could not load review history");
  expect(screen.queryByText("Private waive")).toBeNull();
});

it("keeps the notice labels and offers withdrawal only for the unmarked school notice", async () => {
  await act(async () => { render(<Panel />); });
  expect(screen.getAllByText("Parent informed")).toHaveLength(3);
  const buttons = screen.getAllByRole("button", { name: /Withdraw school notice/ });
  expect(buttons).toHaveLength(1);
  expect(buttons[0].getAttribute("aria-label")).toContain("Ava");
  await act(async () => { fireEvent.click(buttons[0]); });
  expect(api.rpc).toHaveBeenCalledWith("withdraw_absence_notice", { p_notice_id: "staff-note" });
});
