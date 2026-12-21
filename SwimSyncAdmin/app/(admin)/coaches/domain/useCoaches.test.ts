import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, type Mock, vi } from "vitest";
import { useCoaches } from "./useCoaches";

let read: Mock;
let disable: Mock;
let reactivate: Mock;
let sessions: Mock;
let enrolments: Mock;
let attendance: Mock;
let trials: Mock;
let makeups: Mock;
vi.mock("../dao/coaches.repo", () => ({
  fetchCoachPage: (...args: unknown[]) => read(...args),
  fetchCoachChoices: () => undefined,
  loadSessionCoaches: (...args: unknown[]) => sessions(...args),
  loadEnrolments: (...args: unknown[]) => enrolments(...args),
  loadAttendance: (...args: unknown[]) => attendance(...args),
  loadTrials: (...args: unknown[]) => trials(...args),
  loadMakeups: (...args: unknown[]) => makeups(...args),
}));
vi.mock("../dao/coaches.api", () => ({
  disableCoach: (...args: unknown[]) => disable(...args),
  reactivateCoach: (...args: unknown[]) => reactivate(...args),
}));

const rows = Array.from({ length: 1001 }, (_, i) => ({
  id: String(i), profile_id: "p" + i, full_name: "Coach " + i, phone: null,
  email: "—", class_titles: ["Lane"], disabled_at: null,
}));
const page = { total: 1, scopeTotal: rows.length, revision: "a".repeat(64), offset: 0, rows: [rows[0]] };

beforeEach(() => {
  sessions = vi.fn().mockResolvedValue({ data: [], error: null });
  enrolments = vi.fn().mockResolvedValue({ data: [], error: null });
  attendance = vi.fn().mockResolvedValue({ data: [], error: null });
  trials = vi.fn().mockResolvedValue({ data: [], error: null });
  makeups = vi.fn().mockResolvedValue({ data: [], error: null });
  reactivate = vi.fn().mockResolvedValue({ ok: true, json: {} });
  disable = vi.fn().mockResolvedValue({ ok: true, json: {} });
  read = vi.fn().mockResolvedValue(page);
});

it("collects every other active coach independently of the visible query and refreshes after disable", async () => {
  const { result } = renderHook(useCoaches);
  await waitFor(() => expect(result.current.list.page?.total).toBe(1));
  act(() => result.current.list.change({ search: "Coach 0", filters: { classes: ["lane"] } }));
  await waitFor(() => expect(read.mock.lastCall?.[0].search).toBe("Coach 0"));
  read.mockResolvedValueOnce({ ...page, rows: rows.slice(0, 1000), total: rows.length })
    .mockResolvedValueOnce({ ...page, offset: 1000, rows: rows.slice(1000), total: rows.length });
  act(() => result.current.openDisable(rows[0]));
  await waitFor(() => expect(result.current.replacementOptions).toHaveLength(1000));
  expect(result.current.replacementOptions.map(row => row.id)).toEqual(rows.slice(1).map(row => row.id));
  expect(read.mock.calls.slice(-2).map(([query]) => query)).toEqual([0, 1000].map(offset => expect.objectContaining({
    offset, limit: 1000, search: "", filters: { status: ["active"] },
  })));
  act(() => result.current.setReplacementId("1000"));
  await act(async () => { await result.current.handleDisable(); });
  expect(disable).toHaveBeenCalledWith("0", "1000");
  expect(read.mock.lastCall?.[0].search).toBe("Coach 0");
});

it("withholds partial replacements and prevents disable if the second page fails", async () => {
  const { result } = renderHook(useCoaches);
  await waitFor(() => expect(result.current.list.page?.total).toBe(1));
  read.mockResolvedValueOnce({ ...page, rows: rows.slice(0, 1000), total: rows.length })
    .mockRejectedValueOnce(new Error("offline"));
  act(() => result.current.openDisable(rows[0]));
  await waitFor(() => expect(result.current.replacementError).toBeTruthy());
  expect(result.current.replacementOptions).toEqual([]);
  act(() => result.current.setReplacementId("1"));
  await act(async () => { await result.current.handleDisable(); });
  expect(disable).not.toHaveBeenCalled();
});

it("ignores a late replacement list after opening a different coach", async () => {
  const { result } = renderHook(useCoaches);
  await waitFor(() => expect(result.current.list.page?.total).toBe(1));
  let finish!: (data: typeof page) => void;
  read.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce({ ...page, rows: [rows[2]] });
  act(() => result.current.openDisable(rows[0]));
  await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  act(() => result.current.openDisable(rows[1]));
  await waitFor(() => expect(result.current.replacementOptions).toEqual([rows[2]]));
  await act(async () => { finish({ ...page, rows: [rows[1]] }); });
  expect(result.current.replacementOptions).toEqual([rows[2]]);
});

it("can disable a coach without classes without requesting replacements", async () => {
  const { result } = renderHook(useCoaches);
  await waitFor(() => expect(result.current.list.page?.total).toBe(1));
  act(() => result.current.openDisable({ ...rows[0], class_titles: [] }));
  await waitFor(() => expect(result.current.impact).toEqual([]));
  expect(read).toHaveBeenCalledTimes(1);
  await act(async () => { await result.current.handleDisable(); });
  expect(disable).toHaveBeenCalledWith("0", null);
});

it.each(["disable", "reactivate"] as const)("blocks duplicate %s requests and allows retry after rejection", async action => {
  const { result } = renderHook(useCoaches);
  await waitFor(() => expect(result.current.list.page?.total).toBe(1));
  if (action === "disable") {
    act(() => result.current.openDisable({ ...rows[0], class_titles: [] }));
    await waitFor(() => expect(result.current.impact).toEqual([]));
  } else {
    act(() => result.current.openReactivate({ ...rows[0], disabled_at: "2026-01-01" }));
  }

  const request = action === "disable" ? disable : reactivate;
  const submit = () => action === "disable" ? result.current.handleDisable() : result.current.handleReactivate();
  const modal = () => action === "disable" ? result.current.disableModal : result.current.reactivateModal;
  let reject!: (error: Error) => void;
  request.mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
  let pending!: Promise<void[]>;
  act(() => { pending = Promise.all([submit(), submit()]); });
  expect(request).toHaveBeenCalledTimes(1);
  expect(result.current.actionBusy).toBe(true);
  await act(async () => {
    reject(new Error("offline"));
    await pending;
  });
  expect(result.current.actionBusy).toBe(false);
  expect(result.current.actionError).toBeTruthy();
  expect(modal()?.id).toBe("0");

  await act(async () => { await submit(); });
  expect(request).toHaveBeenCalledTimes(2);
  expect(result.current.actionError).toBeNull();
  expect(modal()).toBeNull();
});

it("blocks disable after a failed impact check until retry succeeds for the same coach", async () => {
  sessions.mockResolvedValueOnce({ data: null, error: new Error("offline") });
  const { result } = renderHook(useCoaches);
  await waitFor(() => expect(result.current.list.page?.total).toBe(1));
  const coach = { ...rows[0], class_titles: [] };
  act(() => result.current.openDisable(coach));
  await waitFor(() => expect(result.current.impactError).toBeTruthy());
  await act(async () => { await result.current.handleDisable(); });
  expect(disable).not.toHaveBeenCalled();
  expect(result.current.disableModal).toEqual(coach);

  act(() => result.current.retryDisableChecks());
  await waitFor(() => expect(result.current.impact).toEqual([]));
  expect(sessions.mock.calls).toEqual([[coach.id], [coach.id]]);
  expect(result.current.impactError).toBeNull();
  expect(result.current.disableModal).toEqual(coach);
  await act(async () => { await result.current.handleDisable(); });
  expect(disable).toHaveBeenCalledWith(coach.id, null);
});

const overrideId = "16800003-0000-4000-8000-000000000001";
const sessionId = "16800001-0000-4000-8000-000000000001";
const classId = "16800002-0000-4000-8000-000000000001";

it.each([
  null,
  { id: sessionId, class_id: classId, session_date: "unknown", classes: null },
])("blocks disable when an override is missing its lesson details until retry succeeds %j", async lesson => {
  sessions.mockResolvedValueOnce({ data: [{ id: overrideId, lesson_sessions: lesson }], error: null });
  const { result } = renderHook(useCoaches);
  await waitFor(() => expect(result.current.list.page?.total).toBe(1));
  const coach = { ...rows[0], class_titles: [] };
  await act(async () => { result.current.openDisable(coach); });
  expect(sessions).toHaveBeenCalledWith(coach.id);
  await act(async () => { await result.current.handleDisable(); });
  expect(disable).not.toHaveBeenCalled();
  expect(result.current.impactError).toBe("Lesson details are missing.");
  expect(result.current.disableModal).toEqual(coach);
  expect(result.current.impact).toBeNull();
  act(() => result.current.retryDisableChecks());
  await waitFor(() => expect(result.current.impact).toEqual([]));
  expect(sessions.mock.calls).toEqual([[coach.id], [coach.id]]);
  expect(result.current.impactError).toBeNull();
  await act(async () => { await result.current.handleDisable(); });
  expect(disable).toHaveBeenCalledExactlyOnceWith(coach.id, null);
  expect(result.current.disableModal).toBeNull();
});

it.each(["trial", "makeup"])("blocks disable until a failed %s booking check succeeds", async kind => {
  const lesson = { id: sessionId, class_id: classId, session_date: "2000-02-29", classes: null };
  sessions.mockResolvedValue({ data: [{ id: overrideId, lesson_sessions: lesson }], error: null });
  const bookings = kind === "trial" ? trials : makeups;
  bookings.mockResolvedValueOnce({ data: null, error: new Error("Booking details are missing.") });
  const { result } = renderHook(useCoaches);
  await waitFor(() => expect(result.current.list.page?.total).toBe(1));
  const coach = { ...rows[0], class_titles: [] };
  act(() => result.current.openDisable(coach));
  await waitFor(() => expect(result.current.impactError).toBe("Booking details are missing."));
  expect(enrolments).toHaveBeenCalledExactlyOnceWith([classId]);
  expect(attendance).toHaveBeenCalledExactlyOnceWith([sessionId]);
  expect(trials).toHaveBeenCalledExactlyOnceWith([classId], ["2000-02-29"]);
  expect(makeups).toHaveBeenCalledExactlyOnceWith([classId], ["2000-02-29"]);
  expect(result.current.impact).toBeNull();
  await act(async () => { await result.current.handleDisable(); });
  expect(disable).not.toHaveBeenCalled();
  expect(result.current.disableModal).toEqual(coach);
  act(() => result.current.retryDisableChecks());
  await waitFor(() => expect(result.current.impact).toEqual([]));
  expect(bookings).toHaveBeenCalledTimes(2);
  expect(result.current.impactError).toBeNull();
  await act(async () => { await result.current.handleDisable(); });
  expect(disable).toHaveBeenCalledExactlyOnceWith(coach.id, null);
  expect(result.current.disableModal).toBeNull();
});

it("shows a fallback and blocks disable when the impact error has no message", async () => {
  sessions.mockResolvedValueOnce({ data: null, error: new Error() });
  const { result } = renderHook(useCoaches);
  await waitFor(() => expect(result.current.list.page?.total).toBe(1));
  act(() => result.current.openDisable({ ...rows[0], class_titles: [] }));
  await waitFor(() => expect(result.current.impactError).toBe("could not read the marking backlog"));
  await act(async () => { await result.current.handleDisable(); });
  expect(disable).not.toHaveBeenCalled();
});
