import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { TimelineRow } from "../domain/progressTimeline";

const rpc = vi.hoisted(() => ({ studentTimeline: vi.fn(), updateHistory: vi.fn(), shareUpdate: vi.fn(), editSharedUpdate: vi.fn(), takeBackUpdate: vi.fn() }));
vi.mock("../dao/progress.rpc", () => rpc);
vi.mock("@/lib/lessonDates", async (load) => ({ ...(await load<object>()), todayInSg: () => "2026-12-24" }));

import { ProgressTimeline } from "./ProgressTimeline";

const row = (over: Partial<TimelineRow>): TimelineRow => ({
  entry_key: "update:u1", kind: "update", happened_on: "2026-10-26", is_mine: false, can_change: false, words: "Good kick.", coach_name: "Lee", update_id: "u1",
  update_status: "shared", update_version: 2, original_words: "Good kick.", grade_changes: null, from_level: null, to_level: null, level_move: null, ...over,
});
const ok = <T,>(data: T) => ({ data, error: null });
const CHANGED = { data: null, error: { code: "PU001", message: "This update changed since you opened it. Look at it again." } };
const box = () => screen.getByRole<HTMLTextAreaElement>("textbox");
const press = async (name: string) => {
  await act(async () => fireEvent.click(screen.getByRole("button", { name })));
};
const open = async (readOnly = false, rows = [row({})]) => {
  rpc.studentTimeline.mockResolvedValue(ok(rows));
  const view = render(<ProgressTimeline studentId="s1" readOnly={readOnly} />);
  await waitFor(() => expect(screen.queryByText("Loading progress…")).toBeNull());
  return view;
};
const buttons = () => screen.queryAllByRole("button").map((b) => b.textContent);

beforeEach(() => {
  rpc.studentTimeline = vi.fn();
  rpc.updateHistory = vi.fn().mockResolvedValue(ok([]));
  rpc.shareUpdate = vi.fn().mockResolvedValue(ok(3));
  rpc.editSharedUpdate = vi.fn().mockResolvedValue(ok(3));
  rpc.takeBackUpdate = vi.fn().mockResolvedValue(ok(3));
});

it.each([
  ["shared", "Shared", ["Edit", "Take back", "Show changes"]],
  ["taken_back", "Taken back", ["Share again", "Show changes"]],
  ["not_shared", "Not shared", ["Share again", "Show changes"]],
  ["waiting", "Waiting for review", ["Show changes"]],
])("%s: the status in words, and only what can be done", async (update_status, label, offered) => {
  await open(false, [row({ update_status })]);
  expect(screen.getByText(label)).toBeTruthy();
  expect(buttons()).toEqual(offered);
  expect(screen.queryAllByRole("link", { name: "Check it in Progress updates" })).toHaveLength(update_status === "waiting" ? 1 : 0);
});

it("an admin who can only view reads everything and changes nothing", async () => {
  await open(true, [row({}), row({ entry_key: "update:u2", update_id: "u2", update_status: "not_shared" }), row({ entry_key: "update:u3", update_id: "u3", update_status: "waiting" })]);
  expect(buttons()).toEqual(["Show changes", "Show changes", "Show changes"]);
  expect(screen.queryAllByRole("link")).toEqual([]);
});

it("shows the coach's own words, grades and levels", async () => {
  await open(false, [
    row({ original_words: "good kik" }),
    row({ entry_key: "g", kind: "grades", grade_changes: [{ skill: "Glide", from: null, to: "Mastered" }], update_id: null }),
    row({ entry_key: "l", kind: "level", level_move: "up", from_level: "Seahorse", to_level: "Dolphin", update_id: null }),
  ]);
  expect(screen.getByText("good kik").parentElement!.textContent).toBe("The coach's own wordsgood kik");
  expect(screen.getByTestId("progress-grade").textContent).toBe("26 Oct, AssessmentGlideFirst graded, Mastered");
  expect(screen.getByTestId("progress-up").textContent).toBe("26 Oct, SchoolMoved up to DolphinFrom Seahorse");
});

it("an edit sends the version on screen, and can't be saved until something changed", async () => {
  await open();
  await press("Edit");
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save" }).disabled).toBe(true);
  fireEvent.change(box(), { target: { value: "Strong kick." } });
  rpc.studentTimeline.mockResolvedValue(ok([row({ words: "Strong kick.", update_version: 3 })]));
  await press("Save");
  expect(rpc.editSharedUpdate.mock.calls).toEqual([["u1", 2, "Strong kick."]]);
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByText("Strong kick.")).toBeTruthy();
});

it("take back asks first, then sends the version on screen", async () => {
  await open();
  await press("Take back");
  expect(screen.getByText("Take this back? The parent will no longer see it.")).toBeTruthy();
  await press("Cancel");
  expect(rpc.takeBackUpdate).not.toHaveBeenCalled();
  await press("Take back");
  rpc.studentTimeline.mockResolvedValue(ok([row({ update_status: "taken_back", update_version: 3 })]));
  await press("Yes, take it back");
  expect(rpc.takeBackUpdate.mock.calls).toEqual([["u1", 2]]);
  expect(screen.getByText("Taken back")).toBeTruthy();
});

it("share again shares, with or without a change to the words", async () => {
  await open(false, [row({ update_status: "not_shared", update_version: 2 })]);
  await press("Share again");
  await press("Share with parent");
  expect(rpc.shareUpdate.mock.calls).toEqual([["u1", 2, "Good kick."]]);
  expect(rpc.editSharedUpdate).not.toHaveBeenCalled();
});

it("refused because it changed: typed words stay beside the new ones, and the next save carries the new version", async () => {
  await open();
  await press("Edit");
  fireEvent.change(box(), { target: { value: "Strong kick." } });
  rpc.editSharedUpdate.mockResolvedValueOnce(CHANGED);
  rpc.studentTimeline.mockResolvedValue(ok([row({ words: "Kicks well.", update_version: 3 })]));
  await press("Save");
  expect(screen.getByRole("alert").textContent).toBe(CHANGED.error.message);
  expect(box().value).toBe("Strong kick.");
  expect(screen.getByTestId("words-now").textContent).toContain("The parent now sees:Kicks well.");
  await press("Save");
  expect(rpc.editSharedUpdate.mock.calls.at(-1)).toEqual(["u1", 3, "Strong kick."]);
});

it("taken back by someone else during an edit: the words stay and the button now shares", async () => {
  await open();
  await press("Edit");
  fireEvent.change(box(), { target: { value: "Strong kick." } });
  rpc.editSharedUpdate.mockResolvedValueOnce(CHANGED);
  rpc.studentTimeline.mockResolvedValue(ok([row({ update_status: "taken_back", update_version: 3 })]));
  await press("Save");
  await press("Share with parent");
  expect(rpc.shareUpdate.mock.calls).toEqual([["u1", 3, "Strong kick."]]);
});

it("typed words survive a lost connection and an update that has gone", async () => {
  await open();
  await press("Edit");
  fireEvent.change(box(), { target: { value: "Strong kick." } });
  rpc.editSharedUpdate.mockRejectedValueOnce(new Error("offline"));
  rpc.studentTimeline.mockRejectedValueOnce(new Error("offline"));
  await press("Save");
  expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([
    "Could not refresh progress, so it may be out of date. Retry", "Could not save this. Check your connection and try again.",
  ]);
  expect(box().value).toBe("Strong kick.");
  rpc.studentTimeline.mockResolvedValue(ok([]));
  await press("Retry");
  expect(screen.getByText("Strong kick.")).toBeTruthy();
});

it("only one update can be changed at a time", async () => {
  await open(false, [row({}), row({ entry_key: "update:u2", update_id: "u2" })]);
  const second = within(screen.getAllByTestId("progress-update")[1]);
  fireEvent.click(within(screen.getAllByTestId("progress-update")[0]).getByRole("button", { name: "Edit" }));
  expect(second.getByRole<HTMLButtonElement>("button", { name: "Edit" }).disabled).toBe(true);
});

it("who changed what and when opens on request, and says when it can't load", async () => {
  await open();
  expect(rpc.updateHistory).not.toHaveBeenCalled();
  rpc.updateHistory.mockResolvedValueOnce({ data: null, error: { message: "x" } });
  await press("Show changes");
  expect(screen.getByRole("alert").textContent).toContain("Could not load the changes.");
  await press("Hide changes");
  rpc.updateHistory.mockResolvedValue(ok([
    { update_version: 1, update_status: "waiting", words: "good kik", changed_by_name: "Lee", changed_at: "2026-10-26T02:00:00+00:00" },
    { update_version: 2, update_status: "shared", words: "Good kick.", changed_by_name: "Mei", changed_at: "2026-10-26T03:00:00+00:00" },
  ]));
  await press("Show changes");
  const lines = within(screen.getByTestId("update-history")).getAllByRole("listitem");
  expect(lines.map((li) => li.textContent!.replace(/\s/g, " "))).toEqual([
    "WrittenLee, 26 Oct, 10:00 amgood kik", "Words changed and sharedMei, 26 Oct, 11:00 amGood kick.",
  ]);
});

it("a late answer for one child never shows under another", async () => {
  let slow = (_: unknown) => {};
  rpc.studentTimeline.mockReturnValueOnce(new Promise((resolve) => { slow = resolve; })).mockResolvedValue(ok([row({ words: "Second child." })]));
  const view = render(<ProgressTimeline studentId="s1" />);
  view.rerender(<ProgressTimeline studentId="s2" />);
  await screen.findByText("Second child.");
  await act(async () => slow(ok([row({ words: "First child." })])));
  expect(screen.queryByText("First child.")).toBeNull();
});

it("nothing yet is said only when it was read", async () => {
  rpc.studentTimeline.mockResolvedValue({ data: null, error: { message: "x" } });
  render(<ProgressTimeline studentId="s1" />);
  expect((await screen.findByRole("alert")).textContent).toContain("Could not load progress.");
  expect(screen.queryByText(/No updates, grades/)).toBeNull();
  rpc.studentTimeline.mockResolvedValue(ok([]));
  await press("Retry");
  expect(screen.getByText("No updates, grades or level changes yet.")).toBeTruthy();
});

it.each([
  ["a take back", ["Take back", "Yes, take it back"], () => {}],
  ["an edit", ["Edit", "Save"], () => fireEvent.change(box(), { target: { value: "Strong kick." } })],
])("%s that saved but could not be read back never shows the old state as current", async (_what, [first, last], typeWords) => {
  await open(false, [row({}), row({ entry_key: "update:u2", update_id: "u2", words: "Floats alone." })]);
  const entry = within(screen.getAllByTestId("progress-update")[0]);
  fireEvent.click(entry.getByRole("button", { name: first }));
  typeWords();
  rpc.studentTimeline.mockRejectedValueOnce(new Error("offline"));
  await act(async () => fireEvent.click(entry.getByRole("button", { name: last })));
  expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([
    "Your change was saved, but the list could not be refreshed. Retry to see what the parent sees now. Retry",
  ]);
  expect(entry.queryByText("Shared")).toBeNull();
  expect(entry.queryByText("Good kick.")).toBeNull();
  expect(entry.getAllByRole("button").map((b) => b.textContent)).toEqual(["Retry"]);
  expect(screen.getByText("Floats alone.")).toBeTruthy();
  rpc.studentTimeline.mockResolvedValue(ok([row({ update_status: "taken_back", update_version: 3 })]));
  await press("Retry");
  expect(screen.getByText("Taken back")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});
