import React from "react";
import { render, screen } from "@testing-library/react-native";
import { MarkTargetPanel } from "./MarkTargetPanel";
import { StudentList } from "./StudentList";
import { PastSessions } from "./PastSessions";
import type { Student, Session } from "../types";

jest.mock("expo-router", () => ({ router: { push: jest.fn(), back: jest.fn() } }));
jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  return { Ionicons: (p: { name: string }) => <Text>{`icon:${p.name}`}</Text> };
});

const kid = (id: string, name: string): Student => ({
  id, full_name: name, date_of_birth: null, level_label: null, level_note: null, level_skills: [],
});

function renderRoster(students: Student[], sessions: Session[], markTarget: { date: string } | null) {
  render(
    <>
      <MarkTargetPanel id="c1" markTarget={markTarget} todayDate="2026-10-13" windowStart={null} students={students} />
      <StudentList
        id="c1" students={students} duplicateNames={new Set()}
        openLevelFor={null} setOpenLevelFor={() => {}}
      />
      <PastSessions id="c1" sessions={sessions} nothingToMark={!markTarget} />
    </>
  );
}

describe("coach roster UI", () => {
  it("an empty class shows ONE empty state", () => {
    renderRoster([], [], null);
    expect(screen.getByText("No students enrolled")).toBeTruthy();
    expect(screen.queryByText("No lessons to mark yet")).toBeNull();
    expect(screen.queryByText("No sessions recorded yet")).toBeNull();
    expect(screen.queryByText("Past Sessions")).toBeNull();
  });

  it("students but no lesson yet: the mark panel says so", () => {
    renderRoster([kid("a", "Anna Tan")], [], null);
    expect(screen.getByText("No lessons to mark yet")).toBeTruthy();
  });

  it("a coach can grade a child's skills but not take the child out of the class", () => {
    renderRoster([kid("a", "Anna Tan"), kid("b", "Ben Lim")], [], { date: "2026-10-10" });
    expect(screen.getAllByText("Skills").length).toBe(2);
    expect(screen.queryByText(/Remove/)).toBeNull();
  });

  it("a past lesson's state is a status tag", () => {
    const s: Session = {
      id: null, session_date: "2026-10-10", summary: "",
      progress: { kind: "unmarked", total: 2 } as Session["progress"],
    };
    renderRoster([kid("a", "Anna Tan")], [s], { date: "2026-10-10" });
    expect(screen.getByText("Not marked").props.className).toContain("text-status-warning-text");
  });
});
