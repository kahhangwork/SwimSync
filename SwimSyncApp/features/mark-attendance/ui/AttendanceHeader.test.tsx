import React from "react";
import { render, screen, fireEvent } from "@testing-library/react-native";
import AttendanceHeader from "./AttendanceHeader";

jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  const Glyph = (p: { name: string }) => <Text>{`icon:${p.name}`}</Text>;
  return { Ionicons: Glyph, Feather: Glyph };
});

function renderHeader(over: Partial<{ readOnly: boolean }> = {}) {
  const leaveScreen = jest.fn();
  render(
    <AttendanceHeader
      readOnly={over.readOnly ?? false}
      classTitle="Tadpoles"
      date="2026-09-21"
      leaveScreen={leaveScreen}
    />
  );
  return { leaveScreen };
}

describe("AttendanceHeader", () => {
  it("an editable lesson says 'Mark Attendance' and names the lesson", () => {
    renderHeader();
    expect(screen.getByText("Mark Attendance")).toBeTruthy();
    expect(screen.getByText(/^Tadpoles · /)).toBeTruthy();
    expect(screen.queryByText("Set all")).toBeNull();
  });

  it("read-only says 'Lesson Attendance'", () => {
    renderHeader({ readOnly: true });
    expect(screen.getByText("Lesson Attendance")).toBeTruthy();
    expect(screen.queryByText("Mark Attendance")).toBeNull();
  });

  it("the back chevron leaves the screen", () => {
    const { leaveScreen } = renderHeader();
    fireEvent.press(screen.getByText("icon:chevron-back"));
    expect(leaveScreen).toHaveBeenCalledTimes(1);
  });
});
