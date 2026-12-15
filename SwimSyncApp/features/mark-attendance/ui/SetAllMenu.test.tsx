import React from "react";
import { render, screen, fireEvent } from "@testing-library/react-native";
import SetAllMenu from "./SetAllMenu";
import { SET_ALL_OPTIONS } from "@/lib/attendanceBulk";

function renderMenu(menuOpen = true) {
  const setMenuOpen = jest.fn();
  const onSetAll = jest.fn();
  const utils = render(
    <SetAllMenu menuOpen={menuOpen} setMenuOpen={setMenuOpen} onSetAll={onSetAll} />
  );
  return { setMenuOpen, onSetAll, ...utils };
}

describe("SetAllMenu", () => {
  it("renders nothing while closed", () => {
    const { toJSON } = renderMenu(false);
    expect(toJSON()).toBeNull();
  });

  it("lists every bulk option and never Trial", () => {
    renderMenu();
    for (const opt of SET_ALL_OPTIONS) {
      expect(screen.getByText(opt.label)).toBeTruthy();
    }
    expect(screen.queryByText(/Trial/)).toBeNull();
  });

  it.each([
    ["Present", { top: "present", sub: null }],
    ["Absent", { top: "absent", sub: null }],
    ["Cancelled — Rain", { top: "cancelled", sub: "rain" }],
    ["Cancelled — Coach", { top: "cancelled", sub: "coach" }],
  ])("pressing an option applies exactly that option — %s", (label, want) => {
    const { onSetAll } = renderMenu();
    fireEvent.press(screen.getByText(label));
    expect(onSetAll).toHaveBeenCalledTimes(1);
    expect(onSetAll).toHaveBeenCalledWith(expect.objectContaining({ label, ...want }));
  });

  it("the backdrop closes without applying anything", () => {
    const { onSetAll, setMenuOpen, UNSAFE_root } = renderMenu();
    const { Pressable } = jest.requireActual("react-native");
    const backdrop = UNSAFE_root.findByType(Pressable);
    fireEvent.press(backdrop);
    expect(setMenuOpen).toHaveBeenCalledWith(false);
    expect(onSetAll).not.toHaveBeenCalled();
  });
});
