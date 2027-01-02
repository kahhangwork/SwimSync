import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, type Mock, vi } from "vitest";
import { GuestsPanel } from "../ui/GuestsPanel";
import type { GuestBookingState } from "./useGuestBooking";
import { useLessonDetail } from "./useLessonDetail";

import { todayInSg } from "@/lib/lessonDates";
const date = todayInSg();
const ok = (data: unknown) => ({ data, error: null });
const guest = { id: "booking", student_id: "guest", students: { full_name: "Trial" } };
const student = (id: string) => ({ id, full_name: "Student", is_active: true, student_class_enrolments: [] });
const enrolled = {
  ...student("enrolled"),
  student_class_enrolments: [{ is_active: true, classes: { id: "home", title: "Home", category_id: "category" } }],
};
let floorDate: string | null;
let picker: Mock;
let reads: Mock;
let sessionReads: Mock;
vi.mock("../dao/lessonDetail.repo", () => ({
  fetchMarkableFloor: async () => floorDate,
  loadAbsenceNotices: async () => ({ data: [], error: null }),
  loadLessonReads: (...args: unknown[]) => reads(...args),
  loadSessionReads: (...args: unknown[]) => sessionReads(...args),
  loadStudentPicker: () => picker(),
}));

beforeEach(() => {
  floorDate = null;
  reads = vi.fn().mockResolvedValue([
    ok({ session: { user: { id: "operator" } } }),
    ok({ id: "class", day_of_week: "sunday", title: "Morning" }),
    ok(null), ok([]), ok([]), ok([guest]), ok([]), ok([]), ok([]), ok(null), ok([]),
  ]);
  sessionReads = vi.fn();
  picker = vi.fn();
});

const down = { data: null, error: { message: "read failed" } };

it.each([4, 10])("shows the error when lesson read %i fails, not a lesson with parts missing", async (part) => {
  const lesson = await reads();
  reads.mockResolvedValue(lesson.with(part, down));
  const { result } = renderHook(() => useLessonDetail("class", "2020-01-05"));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.loadError).toBe("read failed");
  expect(result.current.roster).toEqual([]);
});

it.each(["attendance", "substitutes", "coach absences"])("shows the error when the %s read fails, not an unmarked lesson", async (read) => {
  const lesson = await reads();
  reads.mockResolvedValue(lesson.with(2, ok({ id: "lesson" })));
  sessionReads.mockResolvedValue(["attendance", "substitutes", "coach absences"].map((name) => name === read ? down : ok([])));
  const { result } = renderHook(() => useLessonDetail("class", "2020-01-05"));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.loadError).toBe("read failed");
  expect(result.current.roster).toEqual([]);
});

it("opens attendance and keeps booking cancellation data while the picker loads", async () => {
  let finish!: (data: unknown) => void;
  picker.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const { result } = renderHook(() => useLessonDetail("class", date));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.loadError).toBeNull();
  expect(result.current.roster).toMatchObject([{ studentId: "guest", bookingId: "booking", kind: "trial" }]);
  expect(result.current.pickerPending).toBe(true);
  expect(result.current.kids).toEqual([]);
  expect(result.current.trialKids).toEqual([]);
  await act(async () => { finish(ok([student("trial"), enrolled])); });
  expect(result.current.pickerPending).toBe(false);
  expect(result.current.kids.map(k => k.id)).toEqual(["enrolled"]);
  expect(result.current.trialKids.map(k => k.id)).toEqual(["trial"]);
});

it("clears both lists on reload and ignores a superseded response", async () => {
  let late!: (data: unknown) => void;
  picker.mockResolvedValueOnce(ok([student("old"), enrolled]))
    .mockReturnValueOnce(new Promise(resolve => { late = resolve; }))
    .mockResolvedValueOnce(ok([student("current")]));
  const { result } = renderHook(() => useLessonDetail("class", date));
  await waitFor(() => expect(result.current.trialKids[0]?.id).toBe("old"));
  expect(result.current.kids).toHaveLength(1);
  act(() => result.current.reload());
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.pickerPending).toBe(true);
  expect(result.current.kids).toEqual([]);
  expect(result.current.trialKids).toEqual([]);
  act(() => result.current.reload());
  await waitFor(() => expect(result.current.trialKids[0]?.id).toBe("current"));
  await act(async () => { late(ok([student("stale"), enrolled])); });
  expect(result.current.trialKids.map(k => k.id)).toEqual(["current"]);
  expect(result.current.kids).toEqual([]);
});

it.each(["rejected", "error"])("blocks only new bookings on picker %s and retries without losing edits", async failure => {
  if (failure === "rejected") picker.mockRejectedValueOnce(new Error("offline"));
  else picker.mockResolvedValueOnce({ data: [student("unsafe")], error: { message: "offline" } });
  let finish!: (data: unknown) => void;
  picker.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const setBookKind = vi.fn();
  const gb = { setBookKind, setBookError: vi.fn() } as unknown as GuestBookingState;
  function GuestTest() {
    const ld = useLessonDetail("class", date);
    if (ld.loading || ld.loadError) return null;
    return <>
      <button onClick={() => ld.setDraft({ guest: "present" })}>Mark</button>
      <button onClick={() => ld.setDraft({ guest: null })}>Undo</button>
      <output>{ld.draft.guest}</output>
      <GuestsPanel date={ld.today} ld={ld} gb={gb} />
    </>;
  }
  render(<GuestTest />);
  await screen.findByText(/Could not load students/i);
  const buttons = () => screen.getAllByRole("button", { name: /Book a/ });
  expect(buttons()).toHaveLength(2);
  for (const button of buttons()) {
    expect(button).toHaveProperty("disabled", true);
    fireEvent.click(button);
  }
  expect(setBookKind).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Mark" }));
  fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
  expect(screen.getByText(/Loading students/i)).toBeTruthy();
  for (const button of buttons()) expect(button).toHaveProperty("disabled", true);
  await act(async () => { finish(ok([student("valid"), enrolled])); });
  expect(screen.getByText("present")).toBeTruthy();
  expect(reads).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/Save attendance before booking/i)).toBeTruthy();
  for (const button of buttons()) expect(button).toHaveProperty("disabled", true);
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  for (const button of buttons()) fireEvent.click(button);
  expect(setBookKind.mock.calls).toEqual([["makeup"], ["trial"]]);
});

it("does not revive a previous list after navigating away and back during loading", async () => {
  picker.mockResolvedValueOnce(ok([student("old")])).mockReturnValue(new Promise(() => {}));
  const { result, rerender } = renderHook(id => useLessonDetail(id, date), { initialProps: "first" });
  await waitFor(() => expect(result.current.trialKids[0]?.id).toBe("old"));
  rerender("other");
  expect(result.current.trialKids).toEqual([]);
  rerender("first");
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.trialKids).toEqual([]);
  expect(result.current.pickerPending).toBe(true);
});

it("skips the guest picker on past lessons", async () => {
  const { result } = renderHook(() => useLessonDetail("class", "2020-01-01"));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(picker).not.toHaveBeenCalled();
  expect(result.current.pickerPending).toBe(false);
});

it("keeps the roster search and sort when the panel unmounts for reload", async () => {
  picker.mockResolvedValue(ok([]));
  const { result } = renderHook(() => useLessonDetail("class", date));
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => {
    result.current.table.onSearch("Trial");
    result.current.table.sort.toggle("status");
    result.current.reload();
  });
  await waitFor(() => expect(reads).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.table.search).toBe("Trial");
  expect(result.current.table.sort.key).toBe("status");
  expect(result.current.table.visible.map(row => row.studentId)).toEqual(["guest"]);
});

it.each([
  ["a coming lesson", "2999-01-06", null, "absent"],
  ["a past lesson that can still be marked", "2020-01-05", "2019-12-01", "absent"],
  ["a lesson too old to mark", "2020-01-05", "2020-02-01", null],
])("fills in Absent on %s: %s", async (_which, on, floor, mark) => {
  floorDate = floor;
  const lesson = await reads();
  reads.mockResolvedValue(lesson.with(10, ok([{ id: "n", student_id: "guest", received_at: "2019-12-31T09:00:00+08:00" }])));
  picker.mockResolvedValue(ok([]));
  const { result } = renderHook(() => useLessonDetail("class", on));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.draft).toEqual({ guest: mark });
  expect(result.current.dirty).toBe(false);
});

it("does not fill in Absent on a cancelled lesson", async () => {
  floorDate = "2019-12-01";
  const lesson = await reads();
  reads.mockResolvedValue(lesson.with(2, ok({ id: "lesson", cancelled_at: "2020-01-01T00:00:00Z" }))
    .with(10, ok([{ id: "n", student_id: "guest", received_at: "2019-12-31T09:00:00+08:00" }])));
  sessionReads.mockResolvedValue([ok([]), ok([]), ok([])]);
  const { result } = renderHook(() => useLessonDetail("class", "2020-01-05"));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.draft).toEqual({ guest: null });
});
