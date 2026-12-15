import React from "react";
import { render, screen, fireEvent } from "@testing-library/react-native";
import AttendanceActions from "./AttendanceActions";

jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  return { Ionicons: (p: { name: string }) => <Text>{`icon:${p.name}`}</Text> };
});

function renderActions(over: Partial<{ hasStudents: boolean; saving: boolean }> = {}) {
  const setMenuOpen = jest.fn();
  const onSave = jest.fn();
  render(
    <AttendanceActions
      hasStudents={over.hasStudents ?? true}
      menuOpen={false}
      setMenuOpen={setMenuOpen}
      saving={over.saving ?? false}
      onSave={onSave}
    />
  );
  return { setMenuOpen, onSave };
}

describe("AttendanceActions", () => {
  it("with students: Set all beside Save", () => {
    renderActions();
    expect(screen.getByText("Set all")).toBeTruthy();
    expect(screen.getByText("Save Attendance")).toBeTruthy();
  });

  it("no students → Save only, no Set all", () => {
    renderActions({ hasStudents: false });
    expect(screen.queryByText("Set all")).toBeNull();
    expect(screen.getByText("Save Attendance")).toBeTruthy();
  });

  it("Set all toggles the menu", () => {
    const { setMenuOpen } = renderActions();
    fireEvent.press(screen.getByText("Set all"));
    const updater = setMenuOpen.mock.calls[0][0] as (v: boolean) => boolean;
    expect(updater(false)).toBe(true);
    expect(updater(true)).toBe(false);
  });

  it("Save is the route's save, and says so while saving", () => {
    const { onSave } = renderActions();
    fireEvent.press(screen.getByText("Save Attendance"));
    expect(onSave).toHaveBeenCalledTimes(1);

    const again = renderActions({ saving: true });
    fireEvent.press(screen.getByText("Saving…"));
    expect(again.onSave).toHaveBeenCalledTimes(1);
  });
});
