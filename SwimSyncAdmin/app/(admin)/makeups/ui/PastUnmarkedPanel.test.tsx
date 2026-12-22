import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { MakeupsState } from "../domain/useMakeups";
import { PastUnmarkedPanel } from "./PastUnmarkedPanel";

it("draws initials and the class colour beside each unmarked make-up and keeps its words", () => {
  const booking = { id: "b1", student_id: "s1", student_name: "Emma Tan", class_id: "c1", class_title: "Sat 9am", session_date: "2026-12-19", marked: false };
  const m = {
    past: [{ ...booking, class_colour: "rose" }, { ...booking, id: "b2", student_name: "Ben Lim", class_title: "—" }],
    handleCancel: vi.fn(), openConvert: vi.fn(),
  } as unknown as MakeupsState;
  const { container } = render(<PastUnmarkedPanel m={m} />);
  const rows = [...container.querySelectorAll("li")];
  expect(rows.map(row => [...row.children].slice(0, 2).map(cell => cell.textContent)))
    .toEqual([["Emma Tan", "Sat 9am · Sat, 19 Dec"], ["Ben Lim", "— · Sat, 19 Dec"]]);
  expect(rows.map(row => row.querySelector("[data-initials]")?.getAttribute("data-initials"))).toEqual(["ET", "BL"]);
  expect(rows.map(row => row.children[1].querySelector("[aria-hidden]")?.className.match(/bg-\S+/)?.[0])).toEqual(["bg-rose-500", "bg-gray-400"]);
});
