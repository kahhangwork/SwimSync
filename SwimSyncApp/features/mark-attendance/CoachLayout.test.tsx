import React from "react";
import { render, screen } from "@testing-library/react-native";

let mockToMark = 0;
let mockDue = 0;
jest.mock("@/features/progress/domain/useUpdatesDue", () => ({ useUpdatesDue: () => mockDue }));
jest.mock("@/store/useAppStore", () => ({
  useAppStore: (sel: (s: { lessonsToMark: number }) => unknown) => sel({ lessonsToMark: mockToMark }),
}));
jest.mock("@/components/TabBar", () => ({
  useTabScreenOptions: () => ({}),
  appTabIcon: (_name: string, count = 0) => Object.assign(() => null, { count }),
}));
jest.mock("expo-router", () => {
  const { Text: T, View: V } = require("react-native");
  const Tabs = ({ children }: { children: React.ReactNode }) => <V testID="coach-tabs">{children}</V>;
  Tabs.Screen = ({ name, options }: { name: string; options: { title: string; href?: null; tabBarIcon?: { count: number }; tabBarAccessibilityLabel?: string } }) => (
    <T testID={`tab:${name}`}>
      {`${options.title}|${options.href === null ? "hidden" : "shown"}|${options.tabBarIcon?.count || "-"}|${options.tabBarAccessibilityLabel ?? "-"}`}
    </T>
  );
  return { Tabs, router: { replace: jest.fn() } };
});

import CoachLayout from "@/app/(coach)/_layout";

function tabs() {
  return screen.getAllByTestId(/^tab:/).map((el) => [el.props.testID, el.props.children]);
}

describe("coach root layout", () => {
  it("Today, Week, Students and Me are the tabs; the old addresses stay without one", () => {
    mockToMark = 0;
    render(<CoachLayout />);
    expect(tabs()).toEqual([
      ["tab:schedule", "Today|shown|-|Today"],
      ["tab:week", "Week|shown|-|-"],
      ["tab:students", "Students|shown|-|Students"],
      ["tab:settings", "Me|shown|-|-"],
      ["tab:classes", "Classes|hidden|-|-"],
      ["tab:pay", "My Pay|hidden|-|-"],
    ]);
  });

  it("the number of lessons left to mark sits on Today, in words for a screen reader", () => {
    mockToMark = 2;
    render(<CoachLayout />);
    expect(tabs()[0]).toEqual(["tab:schedule", "Today|shown|2|Today, 2 not marked"]);
  });

  it("the number of children due an update sits on Students, in words for a screen reader", () => {
    mockDue = 4;
    render(<CoachLayout />);
    expect(tabs()[2]).toEqual(["tab:students", "Students|shown|4|Students, 4 updates due"]);
    mockDue = 0;
  });
});
