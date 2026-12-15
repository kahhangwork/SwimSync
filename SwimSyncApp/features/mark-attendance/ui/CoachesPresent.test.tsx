import React from "react";
import { render, screen, fireEvent } from "@testing-library/react-native";
import CoachesPresent from "./CoachesPresent";

type Shadow = { coach_id: string; name: string; present: boolean };
const SHADOWS: Shadow[] = [
  { coach_id: "c1", name: "Coach Amy", present: true },
  { coach_id: "c2", name: "Coach Raj", present: true },
];

describe("CoachesPresent", () => {
  it("renders nothing when read-only or with no shadows", () => {
    const a = render(
      <CoachesPresent readOnly shadowsHere={SHADOWS} setShadowsHere={jest.fn()} />
    );
    expect(a.toJSON()).toBeNull();
    a.unmount();
    const b = render(
      <CoachesPresent readOnly={false} shadowsHere={[]} setShadowsHere={jest.fn()} />
    );
    expect(b.toJSON()).toBeNull();
  });

  it("a tap flips only that coach's presence", () => {
    const setShadowsHere = jest.fn();
    render(
      <CoachesPresent readOnly={false} shadowsHere={SHADOWS} setShadowsHere={setShadowsHere} />
    );
    expect(screen.getByText("Coaches present")).toBeTruthy();
    expect(screen.getAllByText("✓")).toHaveLength(2);
    fireEvent.press(screen.getByText("Coach Raj"));
    const updater = setShadowsHere.mock.calls[0][0] as (p: Shadow[]) => Shadow[];
    expect(updater(SHADOWS)).toEqual([
      { coach_id: "c1", name: "Coach Amy", present: true },
      { coach_id: "c2", name: "Coach Raj", present: false },
    ]);
  });
});
