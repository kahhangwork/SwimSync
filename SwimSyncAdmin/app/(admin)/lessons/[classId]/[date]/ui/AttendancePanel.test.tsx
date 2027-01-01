import { useRosterTable } from "../domain/useRosterTable";
import { useState, type ComponentProps } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { RosterRow } from "../types";
import { AttendancePanel } from "./AttendancePanel";

type Props = ComponentProps<typeof AttendancePanel>;
const roster: RosterRow[] = [
  { studentId: "a", name: "Alpha", kind: "enrolled", prev: "present", expected: true, bookingId: null },
  { studentId: "b", name: "Beta", kind: "trial", prev: "absent", expected: true, bookingId: "guest" },
  { studentId: "c", name: "Gamma", kind: "makeup", prev: null, expected: true, bookingId: "other" },
];

function panel(rows = roster, { isFuture = false, newRowsAllowed = true, cancelled = false, enabled = false, unsaved = {} as Props["ld"]["draft"] } = {}) {
  const ask = vi.fn();
  const save = vi.fn();
  const setAll = vi.fn();
  const cancelBooking = vi.fn();
  function Controlled() {
    const [choices, setDraft] = useState<Props["ld"]["draft"]>(
      () => unsaved,
    );
    const base = Object.fromEntries(rows.map(r => [r.studentId, r.prev]));
    const draft = { ...base, ...choices };
    const table = useRosterTable(rows);
    const ld = {
      table, roster: rows, notices: new Map(), base, draft, setDraft, isFuture, newRowsAllowed, cancelled: cancelled ? { reason: "Rain" } : null,
      dirty: rows.some(r => draft[r.studentId] !== r.prev), full: false, markability: null,
      enrolledCount: rows.filter(r => !r.bookingId).length, guestCount: rows.filter(r => r.bookingId).length,
    } as unknown as Props["ld"];
    const sv = { requestSave: () => save(draft), setAll, saving: false, saveMsg: null } as unknown as Props["sv"];
    return <AttendancePanel cls={{ capacity: null, is_active: true } as Props["cls"]} ld={ld} sv={sv}
      gb={{ cancelBooking } as unknown as Props["gb"]} an={{ canRecord: false } as Props["an"]}
      ml={{ enabled, canCorrect: enabled, ask, charging: false, decisions: new Map(), failed: false } as unknown as Props["ml"]} />;
  }
  render(<Controlled />);
  return { save, setAll, cancelBooking, ask };
}

const search = (value: string) => fireEvent.change(screen.getByLabelText("Search roster"), { target: { value } });
const ids = () => screen.getAllByTestId("roster-row").map(row => row.dataset.student);
const mark = (student: string, name: string) =>
  within(screen.getByRole("group", { name: "Status for " + student })).getByRole("button", { name });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const setAll = () => screen.getByLabelText("Set all to");

it("says when each child was first marked and who saved the mark last", () => {
  const at = "2026-02-15T18:20:00+08:00";
  panel([{ ...roster[0], marked: { at, by: "Lee Wei" } }, { ...roster[1], marked: { at, by: null } }, roster[2]]);
  const details = (name: string) => screen.queryByRole("button", { name: `Details: mark for ${name}` });
  fireEvent.click(details("Alpha")!);
  expect(screen.getByText("First marked 15 Feb, 6:20 PM")).toBeTruthy();
  expect(screen.getByText("Last saved by Lee Wei")).toBeTruthy();
  fireEvent.click(details("Alpha")!);
  fireEvent.click(details("Beta")!);
  expect(screen.getByText("First marked 15 Feb, 6:20 PM")).toBeTruthy();
  expect(screen.queryByText(/Last saved by/)).toBeNull();
  expect(details("Gamma")).toBeNull();
});

it("holiday corrections are separate from ordinary marks and the whole day goes through Holidays", () => {
  const rows: RosterRow[] = [{ ...roster[0], prev: "holiday" }, roster[1], roster[2]];
  const { ask, save } = panel(rows, { enabled: true });
  expect(screen.queryByRole("option", { name: "Public holiday" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Holiday" })).toBeNull();
  expect(screen.queryByRole("group", { name: "Status for Alpha" })).toBeNull();
  expect(screen.getByText("Public holiday")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Holidays" }).getAttribute("href")).toBe("/holidays");
  click("Correct holiday: Alpha");
  expect(ask.mock.calls).toEqual([["correct", rows[0]]]);
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(mark("Beta", "Present"));
  expect(screen.getByRole("button", { name: "Correct holiday: Alpha" })).toHaveProperty("disabled", true);
  expect(screen.queryByRole("link", { name: "Holidays" })).toBeNull();
});

it("an ordinary saved mark can be reviewed for one child, an unmarked row cannot", () => {
  const { ask } = panel(roster, { enabled: true });
  expect(screen.queryByRole("button", { name: "More actions for Gamma" })).toBeNull();
  click("More actions for Alpha");
  click("Change to public holiday");
  expect(ask.mock.calls).toEqual([["correct", roster[0]]]);
});

it("searches names, guest kind and saved marks without hiding newly edited rows", () => {
  const { cancelBooking } = panel();
  search("ALPHA");
  expect(ids()).toEqual(["a"]);
  search("Trial");
  expect(ids()).toEqual(["b"]);
  click("Cancel booking");
  expect(cancelBooking.mock.calls).toEqual([[roster[1]]]);
  search("Make-up");
  expect(ids()).toEqual(["c"]);
  search("Present");
  expect(ids()).toEqual(["a"]);
  fireEvent.click(mark("Alpha", "Absent"));
  expect(ids()).toEqual(["a"]);
  expect(mark("Alpha", "Absent").getAttribute("aria-pressed")).toBe("true");
  search("Absent");
  expect(ids()).toEqual(["b"]);
  expect(setAll()).toHaveProperty("disabled", true);
  click("Clear all");
  expect(ids()).toEqual(["a", "b", "c"]);
  expect(setAll()).toHaveProperty("disabled", false);
});

it("intersects student and saved status filters and clears both without resetting drafts", async () => {
  panel();
  click("Filters");
  expect(screen.getByRole("option", { name: "Student" })).toHaveProperty("value", "studentId");
  expect(screen.getByRole("option", { name: "Status" })).toHaveProperty("value", "status");
  fireEvent.click(await screen.findByRole("checkbox", { name: /Alpha/ }));
  fireEvent.click(screen.getByRole("checkbox", { name: /Beta/ }));
  click("Apply");
  expect(ids()).toEqual(["a", "b"]);
  expect(setAll()).toHaveProperty("disabled", true);
  click("Filters");
  fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "status" } });
  fireEvent.click(await screen.findByRole("checkbox", { name: "Absent" }));
  click("Apply");
  expect(ids()).toEqual(["b"]);
  fireEvent.click(mark("Beta", "Present"));
  expect(ids()).toEqual(["b"]);
  click("Clear all");
  expect(ids()).toEqual(["a", "b", "c"]);
  expect(mark("Beta", "Present").getAttribute("aria-pressed")).toBe("true");
});

it("sorts both directions by student and by saved status rather than the draft", () => {
  panel(roster.slice(0, 2));
  fireEvent.click(mark("Beta", "Present"));
  click("Student");
  expect(ids()).toEqual(["b", "a"]);
  click("Student");
  expect(ids()).toEqual(["a", "b"]);
  click("Status");
  expect(ids()).toEqual(["b", "a"]);
  click("Status");
  expect(ids()).toEqual(["a", "b"]);
});

it("preserves edits across pages and saves the entire draft with a hidden change", () => {
  const rows = Array.from({ length: 51 }, (_, i) => ({
    ...roster[0], studentId: String(i), name: "Swimmer " + String(i).padStart(2, "0"),
  }));
  const { save } = panel(rows);
  expect(ids()).toEqual(rows.slice(0, 50).map(r => r.studentId));
  fireEvent.click(mark("Swimmer 00", "Absent"));
  click("Next");
  expect(ids()).toEqual(["50"]);
  expect(screen.getByRole("status").textContent).toBe("Save attendance includes 1 hidden change.");
  fireEvent.click(mark("Swimmer 50", "Holiday"));
  search("Swimmer 00");
  expect(ids()).toEqual(["0"]);
  expect(mark("Swimmer 00", "Absent").getAttribute("aria-pressed")).toBe("true");
  expect(setAll()).toHaveProperty("disabled", true);
  click("Save attendance");
  expect(save).toHaveBeenCalledTimes(1);
  expect(save.mock.calls[0][0]).toEqual(Object.fromEntries(rows.map(r => [
    r.studentId, r.studentId === "0" ? "absent" : r.studentId === "50" ? "holiday" : "present",
  ])));
});

it("keeps existing corrections available when new rows are forbidden", () => {
  panel(roster, { newRowsAllowed: false });
  expect(mark("Alpha", "Absent")).toHaveProperty("disabled", false);
  expect(mark("Gamma", "Present")).toHaveProperty("disabled", true);
});

it("blocks marking and bulk actions in future lessons", () => {
  panel(roster, { isFuture: true });
  expect(mark("Alpha", "Absent")).toHaveProperty("disabled", true);
  expect(setAll()).toHaveProperty("disabled", true);
  expect(screen.getByTestId("save-attendance")).toHaveProperty("disabled", true);
});

it("keeps bulk and save disabled for cancelled lessons", () => {
  panel(roster, { cancelled: true });
  expect(mark("Alpha", "Absent")).toHaveProperty("disabled", true);
  fireEvent.click(mark("Alpha", "Absent"));
  expect(setAll()).toHaveProperty("disabled", true);
  expect(screen.getByTestId("save-attendance")).toHaveProperty("disabled", true);
});

it("keeps a mark made before the lesson was cancelled from being saved", () => {
  const { save } = panel(roster, { cancelled: true, unsaved: { a: "absent" } });
  expect(screen.getByTestId("save-attendance")).toHaveProperty("disabled", true);
  fireEvent.click(screen.getByTestId("save-attendance"));
  expect(save).not.toHaveBeenCalled();
});

it("blocks a booking reload while a filtered-out attendance edit is pending", () => {
  const { cancelBooking } = panel();
  fireEvent.click(mark("Alpha", "Absent"));
  search("Beta");
  const cancel = screen.getByRole("button", { name: "Cancel booking" });
  expect(cancel).toHaveProperty("disabled", true);
  fireEvent.click(cancel);
  expect(cancelBooking).not.toHaveBeenCalled();
});

it("offers distinct students across 1001 tied names with a last-page match", async () => {
  const rows = Array.from({ length: 1001 }, (_, i) => ({
    ...roster[0], studentId: "child-" + String(i).padStart(4, "0"), name: "Twin",
  }));
  panel(rows);
  click("Filters");
  fireEvent.click(await screen.findByRole("checkbox", { name: /Twin · Enrolled · #1001/ }, { timeout: 10000 }));
  click("Apply");
  expect(ids()).toEqual(["child-1000"]);
  search("#1001");
  expect(ids()).toEqual(["child-1000"]);
  expect(screen.getByRole("group", { name: "Status for Twin · Enrolled · #1001" })).toBeTruthy();
}, 15000);

it("undoes a first mark back to unmarked without discarding other drafts", () => {
  const { save } = panel();
  fireEvent.click(mark("Alpha", "Absent"));
  fireEvent.click(mark("Gamma", "Present"));
  click("Undo mark for Gamma");
  fireEvent.click(screen.getByTestId("save-attendance"));
  expect(save).toHaveBeenCalledWith({ a: "absent", b: "absent", c: null });
  click("Undo mark for Alpha");
  expect(screen.getByTestId("save-attendance")).toHaveProperty("disabled", true);
  for (const button of screen.getAllByRole("button", { name: "Cancel booking" })) {
    expect(button).toHaveProperty("disabled", false);
  }
});
