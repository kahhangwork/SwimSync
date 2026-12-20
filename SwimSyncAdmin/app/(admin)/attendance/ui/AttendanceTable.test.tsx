import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { controlledTableSort } from "@/components/Table";
import type { AttendanceRecord } from "../types";
import { AttendanceTable } from "./AttendanceTable";

it("uses the session cover and ordered shadows and forwards sort and make-up actions", () => {
  const row: AttendanceRecord = {
    id: "mark", lesson_session_id: "session", session_date: "2026-11-23", status: "absent",
    student_id: "student", student_name: "Pat", class_id: "class", class_title: "Freestyle",
    main_coach_id: "cover", coach_name: "Lee", is_cover: true,
    shadow_coach_ids: ["second", "first"], shadow_coach_names: ["Zoe", "Alex"],
  };
  const openMakeup = vi.fn();
  const change = vi.fn();
  render(<AttendanceTable visible={[row]} loading={false} loadError={null} anyFilter={false}
    covMap={new Map()} canBookMakeup={() => true} openMakeup={openMakeup}
    sort={controlledTableSort({ key: "session_date", dir: "desc" }, change)} />);
  screen.getByText("Lee");
  screen.getByText("Cover");
  screen.getByText("+ Zoe (shadow)");
  fireEvent.click(screen.getByRole("button", { name: /more shadow coaches for Pat/ }));
  screen.getByText("+ Alex (shadow)");
  fireEvent.click(screen.getByRole("button", { name: "Coach" }));
  expect(change).toHaveBeenCalledWith({ key: "coach_name", dir: "asc" });
  fireEvent.click(screen.getByRole("button", { name: "Book make-up" }));
  expect(openMakeup).toHaveBeenCalledWith(row);
});

it("shows a matching shadow even when the lesson has no main coach", () => {
  const row: AttendanceRecord = {
    id: "mark", lesson_session_id: "session", session_date: "2026-11-23", status: "present",
    student_id: "student", student_name: "Pat", class_id: "class", class_title: "Freestyle",
    main_coach_id: null, coach_name: null, is_cover: false,
    shadow_coach_ids: ["shadow"], shadow_coach_names: ["Alex"],
  };
  render(<AttendanceTable visible={[row]} loading={false} loadError={null} anyFilter
    covMap={new Map()} canBookMakeup={() => false} openMakeup={vi.fn()}
    sort={controlledTableSort({ key: "session_date", dir: "desc" }, vi.fn())} />);
  screen.getByText("+ Alex (shadow)");
});
