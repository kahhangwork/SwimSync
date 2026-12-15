import React from "react";
import { render, screen } from "@testing-library/react-native";

let mockHasPayouts = false;
jest.mock("@/lib/useCoachHasPayouts", () => ({
  useCoachHasPayouts: () => mockHasPayouts,
}));
jest.mock("@/components/TabBar", () => ({
  useTabScreenOptions: () => ({}),
  tabIcon: () => () => null,
}));
jest.mock("expo-router", () => {
  const { Text: T, View: V } = require("react-native");
  const Tabs = ({ children }: { children: React.ReactNode }) => <V testID="coach-tabs">{children}</V>;
  Tabs.Screen = ({ name, options }: { name: string; options: { title: string; href?: null } }) => (
    <T testID={`tab:${name}`}>{`${options.title}|${options.href === null ? "hidden" : "shown"}`}</T>
  );
  return { Tabs, router: { replace: jest.fn() } };
});

import CoachLayout from "@/app/(coach)/_layout";

function tabs() {
  return screen.getAllByTestId(/^tab:/).map((el) => el.props.testID);
}

describe("coach root layout", () => {
  it("tabs render while useCoachHasPayouts is false or pending", () => {
    mockHasPayouts = false;
    render(<CoachLayout />);
    expect(tabs()).toEqual(["tab:schedule", "tab:classes", "tab:pay", "tab:settings"]);
    expect(screen.getByTestId("tab:schedule")).toHaveTextContent("Schedule|shown");
    expect(screen.getByTestId("tab:classes")).toHaveTextContent("Classes|shown");
    expect(screen.getByTestId("tab:settings")).toHaveTextContent("Settings|shown");
    expect(screen.getByTestId("tab:pay")).toHaveTextContent("My Pay|hidden");
  });

  it("a coach with payouts sees My Pay in the bar", () => {
    mockHasPayouts = true;
    render(<CoachLayout />);
    expect(screen.getByTestId("tab:pay")).toHaveTextContent("My Pay|shown");
  });
});
