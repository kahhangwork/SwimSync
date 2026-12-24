import React from "react";
import { render, screen, fireEvent } from "@testing-library/react-native";
import BlockedLesson from "./BlockedLesson";
import { checkMarkableDate } from "@/lib/attendanceWindow";

jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  const Glyph = (p: { name: string }) => <Text>{`icon:${p.name}`}</Text>;
  return { Ionicons: Glyph, Feather: Glyph };
});

function closedLesson() {
  const check = checkMarkableDate({
    date: "2026-01-05",
    today: "2026-09-27",
    classDayOfWeek: "monday",
    classTitle: "Tadpoles",
    sessionExists: true,
    windowFloor: "2026-08-01",
  });
  if (check.ok) throw new Error("fixture: expected a refusal");
  return check;
}

describe("BlockedLesson", () => {
  it("shows the refusal's title and its reason, verbatim", () => {
    const blocked = closedLesson();
    render(
      <BlockedLesson
        classTitle="Tadpoles"
        date="2026-01-05"
        blocked={blocked}
        leaveScreen={jest.fn()}
      />
    );
    expect(screen.getByText("That lesson is closed")).toBeTruthy();
    expect(screen.getByText(blocked.detail)).toBeTruthy();
    expect(blocked.detail).toMatch(/credit note/);
    expect(screen.getByText(/Tadpoles · /)).toBeTruthy();
  });

  it("offers no marking control at all", () => {
    render(
      <BlockedLesson
        classTitle="Tadpoles"
        date="2026-01-05"
        blocked={closedLesson()}
        leaveScreen={jest.fn()}
      />
    );
    for (const label of ["Present", "Absent", "Cancelled", "Trial", "Set all", "Save"]) {
      expect(screen.queryByText(new RegExp(`^${label}`))).toBeNull();
    }
  });

  it("both exits leave the screen — the back chevron and 'Back to class'", () => {
    const leaveScreen = jest.fn();
    render(
      <BlockedLesson
        classTitle="Tadpoles"
        date="2026-01-05"
        blocked={closedLesson()}
        leaveScreen={leaveScreen}
      />
    );
    fireEvent.press(screen.getByText("Back to class"));
    expect(leaveScreen).toHaveBeenCalledTimes(1);
    fireEvent.press(screen.getByText("icon:chevron-back"));
    expect(leaveScreen).toHaveBeenCalledTimes(2);
  });
});
