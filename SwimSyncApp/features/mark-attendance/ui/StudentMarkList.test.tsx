import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react-native";
import StudentMarkList from "./StudentMarkList";
import type { AttState, StudentRow } from "../types";

const ANNA: StudentRow = { id: "s-anna", full_name: "Anna Tan" };
const BEN: StudentRow = { id: "s-ben", full_name: "Ben Lim" };
const MAKEUP: StudentRow = {
  id: "s-mia",
  full_name: "Mia Ong",
  attendedOnly: true,
  isMakeup: true,
};
const TRIAL: StudentRow = {
  id: "s-tom",
  full_name: "Tom Goh",
  attendedOnly: true,
  isTrial: true,
};

function renderList(
  over: Partial<{
    students: StudentRow[];
    attendance: Record<string, AttState>;
    readOnly: boolean;
  }> = {}
) {
  const setTop = jest.fn();
  const setSub = jest.fn();
  render(
    <StudentMarkList
      students={over.students ?? [ANNA, BEN]}
      attendance={over.attendance ?? {}}
      readOnly={over.readOnly ?? false}
      setTop={setTop}
      setSub={setSub}
    />
  );
  return { setTop, setSub };
}

function card(name: string) {
  let node = screen.getByText(name).parent;
  while (node && within(node).queryAllByText("Absent").length === 0) {
    node = node.parent;
  }
  if (!node) throw new Error(`no card for ${name}`);
  return within(node);
}

function isSelected(el: ReturnType<typeof screen.getByText>) {
  return /\btext-status-/.test(el.props.className ?? "");
}

describe("StudentMarkList", () => {
  it("says so when nobody is enrolled", () => {
    renderList({ students: [] });
    expect(screen.getByText("No students enrolled")).toBeTruthy();
    expect(screen.queryByText("Present")).toBeNull();
  });

  it("renders each child's current mark", () => {
    renderList({
      attendance: {
        [ANNA.id]: { top: "present", sub: null },
      },
    });
    const anna = card("Anna Tan");
    const ben = card("Ben Lim");
    expect(anna.queryByText("Not marked")).toBeNull();
    expect(ben.getByText("Not marked")).toBeTruthy();
    expect(isSelected(anna.getByText("Present"))).toBe(true);
    expect(isSelected(anna.getByText("Absent"))).toBe(false);
    expect(isSelected(ben.getByText("Present"))).toBe(false);
  });

  it("an unmarked child's tag is Warning (DESIGN.md: Not marked = needs doing soon)", () => {
    renderList({ students: [BEN] });
    expect(screen.getByText("Not marked").props.className).toContain("text-status-warning-text");
  });

  it("pressing a status reports that child and that status", () => {
    const { setTop } = renderList();
    fireEvent.press(card("Ben Lim").getByText("Absent"));
    expect(setTop).toHaveBeenLastCalledWith("s-ben", "absent");
    fireEvent.press(card("Anna Tan").getByText("Cancelled"));
    expect(setTop).toHaveBeenLastCalledWith("s-anna", "cancelled");
    fireEvent.press(card("Ben Lim").getByText("Present"));
    expect(setTop).toHaveBeenLastCalledWith("s-ben", "present");
    expect(setTop).toHaveBeenCalledTimes(3);
  });

  it("the cancelled sub-type reports rain vs coach for that child", () => {
    const { setSub } = renderList({
      attendance: { [BEN.id]: { top: "cancelled", sub: null } },
    });
    expect(card("Anna Tan").queryByText("Reason:")).toBeNull();
    fireEvent.press(card("Ben Lim").getByText("Rain"));
    expect(setSub).toHaveBeenLastCalledWith("s-ben", "rain");
    fireEvent.press(card("Ben Lim").getByText("Coach"));
    expect(setSub).toHaveBeenLastCalledWith("s-ben", "coach");
  });

  it("the trial sub-type reports paid vs free — the difference is the charge", () => {
    const { setSub } = renderList({
      students: [TRIAL],
      attendance: { [TRIAL.id]: { top: "trial", sub: null } },
    });
    expect(screen.getByText("Trial type:")).toBeTruthy();
    fireEvent.press(screen.getByText("Free"));
    expect(setSub).toHaveBeenLastCalledWith("s-tom", "free");
    fireEvent.press(screen.getByText("Paid"));
    expect(setSub).toHaveBeenLastCalledWith("s-tom", "paid");
  });

  it("a make-up guest is never offered Trial; a regular and a trial are", () => {
    renderList({ students: [ANNA, MAKEUP, TRIAL] });
    expect(card("Mia Ong").getByText("Make-up")).toBeTruthy();
    expect(card("Mia Ong").queryByText("Trial")).toBeNull();
    expect(card("Mia Ong").getByText("Present")).toBeTruthy();
    expect(card("Anna Tan").getByText("Trial")).toBeTruthy();
    expect(card("Tom Goh").getAllByText("Trial")).toHaveLength(2);
  });

  it("a public-holiday void shows no buttons — the coach cannot change it", () => {
    const { setTop } = renderList({
      students: [ANNA],
      attendance: { [ANNA.id]: { top: "holiday", sub: null } },
    });
    expect(screen.getByText("Public holiday — no charge")).toBeTruthy();
    for (const label of ["Present", "Absent", "Cancelled", "Trial"]) {
      expect(screen.queryByText(label)).toBeNull();
    }
    expect(setTop).not.toHaveBeenCalled();
  });

  it("read-only disables every status and sub-type press", () => {
    const { setTop, setSub } = renderList({
      students: [ANNA, TRIAL],
      attendance: {
        [ANNA.id]: { top: "cancelled", sub: "rain" },
        [TRIAL.id]: { top: "trial", sub: "paid" },
      },
      readOnly: true,
    });
    for (const label of ["Present", "Absent", "Cancelled"]) {
      fireEvent.press(card("Anna Tan").getByText(label));
    }
    fireEvent.press(card("Anna Tan").getByText("Coach"));
    fireEvent.press(card("Tom Goh").getByText("Free"));
    expect(setTop).not.toHaveBeenCalled();
    expect(setSub).not.toHaveBeenCalled();
  });
});
