import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { MakeupsState } from "../domain/useMakeups";
import { PastUnmarkedPanel } from "./PastUnmarkedPanel";

const booking = { id: "b1", student_id: "s1", student_name: "Emma Tan", class_id: "c1", class_title: "Sat 9am", session_date: "2026-12-19", marked: false };
const setup = (past: object[]) => {
  const handleCancel = vi.fn();
  render(<PastUnmarkedPanel m={{ past, handleCancel, cancelling: false } as unknown as MakeupsState} />);
  return { handleCancel, rows: screen.queryAllByRole("listitem") };
};

it("draws initials and the class colour beside each unmarked make-up and keeps its words", () => {
  const { rows } = setup([{ ...booking, class_colour: "rose" }, { ...booking, id: "b2", student_name: "Ben Lim", class_title: "—" }]);
  expect(screen.getByRole("heading").textContent).toBe("2 make-ups still need marking");
  expect(rows.map(row => [...row.children].slice(0, 3).map(cell => cell.textContent)))
    .toEqual([["Emma Tan", "Sat 9am", "Sat 19 Dec 2026"], ["Ben Lim", "—", "Sat 19 Dec 2026"]]);
  expect(rows.map(row => row.querySelector("[data-initials]")?.getAttribute("data-initials"))).toEqual(["ET", "BL"]);
  expect(rows.map(row => row.children[1].querySelector("[aria-hidden]")?.className.match(/bg-\S+/)?.[0])).toEqual(["bg-rose-500", "bg-gray-400"]);
});

it("Mark opens that lesson, and the second row's menu cancels the second booking", () => {
  const { rows, handleCancel } = setup([booking, { ...booking, id: "b2", class_id: "c2", student_name: "Ben Lim" }]);
  expect(within(rows[1]).getByRole("link", { name: "Mark Ben Lim" }).getAttribute("href")).toBe("/lessons/c2/2026-12-19");
  fireEvent.click(within(rows[1]).getByRole("button", { name: "More actions for Ben Lim" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(handleCancel.mock.calls).toEqual([["b2"]]);
});

it("keeps the warning that the month cannot be billed, and shows nothing when all are marked", () => {
  setup([booking]);
  expect(screen.getByText(/can't be billed until these are marked/)).toBeTruthy();
  cleanup();
  setup([]);
  expect(screen.queryByTestId("makeups-past")).toBeNull();
});
