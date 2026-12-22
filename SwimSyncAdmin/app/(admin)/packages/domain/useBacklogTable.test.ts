import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi, type Mock } from "vitest";
import { useBacklogTable } from "./useBacklogTable";
import { WHOLE_PACKAGE } from "./backlogDraw";

let choices: Mock;
let read: Mock;
vi.mock("../dao/backlogPage.rpc", () => ({
  get fetchBacklogChoices() { return choices; },
  get fetchBacklogPage() { return read; },
}));

const initial = {
  offset: 0, total: 1, scopeTotal: 1, revision: "a".repeat(64),
  summary: { total: 1, thisPackage: 1, otherPackage: 0, adhoc: 0, fingerprint: "f".repeat(64) },
  rows: [{ id: "ls:s", lesson_session_id: "ls", student_id: "s", class_id: "c",
    session_date: "2026-09-15", start_time: "07:00:00", student_name: "Ava", class_title: "Group",
    funding_package_id: "p", funding_package_name: "Pack", funds_this: true }],
};
const options = { ...initial, rows: [{ value: "s", label: "Ava" }] };
beforeEach(() => {
  choices = vi.fn().mockResolvedValue(options);
  read = vi.fn().mockResolvedValue(initial);
});

function setup() {
  let finish!: (value: typeof options) => void;
  let fail!: (cause: Error) => void;
  choices.mockReturnValueOnce(new Promise<typeof options>((resolve, reject) => {
    finish = resolve;
    fail = reject;
  }));
  const { result } = renderHook(() => useBacklogTable("p", WHOLE_PACKAGE, initial));
  const stale = Promise.allSettled([result.current.loadChoices("student_name")]);
  return { result, finish, fail, stale };
}

it("ignores an earlier choice error after a later success", async () => {
  const { result, stale, fail } = setup();
  await act(async () => { await result.current.loadChoices("class_title"); });
  await act(async () => {
    fail(new Error("offline"));
    expect((await stale)[0].status).toBe("rejected");
  });
  expect(result.current.choiceError).toBe(false);
});

it("an earlier response cannot clear a newer failure", async () => {
  const { result, stale, finish } = setup();
  choices.mockRejectedValueOnce(new Error("offline"));
  await act(async () => { await expect(result.current.loadChoices("class_title")).rejects.toThrow(); });
  expect(result.current.choiceError).toBe(true);
  await act(async () => {
    finish(options);
    await stale;
  });
  expect(result.current.choiceError).toBe(true);
});

it("changing the query cancels pending choices without failing the next query", async () => {
  const { result, stale, finish } = setup();
  await act(async () => { result.current.setFilters({ student_name: ["s"] }); });
  await act(async () => {
    finish(options);
    expect((await stale)[0].status).toBe("rejected");
  });
  expect(result.current.choiceError).toBe(false);
  expect(result.current.changed).toBe(false);
});

it("blocks a draw if funding changed while reading choices", async () => {
  const { result, stale, finish } = setup();
  await act(async () => {
    finish({ ...options, summary: { ...initial.summary, thisPackage: 0, adhoc: 1 } });
    await stale;
  });
  expect(result.current.changed).toBe(true);
});

it("blocks a draw when a filter reads different lessons with the same counts", async () => {
  const { result, stale, finish } = setup();
  await act(async () => {
    finish({ ...options, summary: { ...initial.summary, fingerprint: "e".repeat(64) } });
    await stale;
  });
  expect(result.current.changed).toBe(true);
});

it("reads every page and filter between the same two dates", async () => {
  const window = { after: "2026-09-01", through: "2026-09-29" };
  const { result } = renderHook(() => useBacklogTable("p", window, initial));
  await act(async () => { result.current.setFilters({ student_name: ["s"] }); });
  await act(async () => { await result.current.loadChoices("class_title"); });
  expect(read.mock.lastCall?.[1]).toEqual(window);
  expect(choices.mock.lastCall?.[1]).toEqual(window);
});

it("blocks a draw when class-sorted page two changes sessions without changing the summary", async () => {
  const lesson = (n: number) => ({ ...initial.rows[0], id: n + ":s", lesson_session_id: String(n) });
  const first = { ...initial, total: 51, scopeTotal: 51, rows: Array.from({ length: 50 }, (_, n) => lesson(n)),
    summary: { ...initial.summary, total: 51, thisPackage: 51 } };
  const baseline = { ...first, revision: "c".repeat(64), rows: [lesson(50), ...first.rows.slice(1)] };
  read.mockResolvedValueOnce(first).mockResolvedValueOnce({
    ...first, revision: "b".repeat(64), offset: 50, rows: [lesson(51)],
  });
  const { result } = renderHook(() => useBacklogTable("p", WHOLE_PACKAGE, baseline));
  await act(async () => { result.current.change({ sort: { key: "class_title", dir: "asc" } }); });
  expect(result.current.page?.revision).toBe(first.revision);
  expect(result.current.changed).toBe(false);
  await act(async () => { result.current.setOffset(50); });
  expect(read.mock.lastCall?.[2]).toMatchObject({ offset: 50, sort: { key: "class_title", dir: "asc" } });
  expect(result.current.changed).toBe(true);
});
